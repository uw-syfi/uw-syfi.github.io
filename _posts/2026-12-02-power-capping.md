---
layout: post
title: "The Missing Term in Speed of Light: Power Capping on Modern GPUs"
date: 2026-12-02
author: "Garv Ghai, Keisuke Kamahori, Dedong Xie, Shihang Li, Baris Kasikci"
excerpt: "GPU kernels are tuned hard, yet real workloads rarely reach data-sheet FLOP/s. On the B200, the power cap is a key reason: heavy tensor-core work hits the 1000 W limit, which drops the clock frequency and slows down the kernel and the kernels that run after it. We characterize this cost and show how scheduling work with power in mind can win some of it back."
tags: [research, energy]
---

**TL;DR:** GPU kernels are tuned hard, yet real workloads rarely reach data-sheet FLOP/s. On the B200, we find the power cap is a key reason: heavy tensor-core work hits the 1000 W limit of the GPU, which drops the clock frequency and slows down the kernel (and the kernels that run after it). We characterize how this cost changes along several axes: how long the heavy work runs, how many SMs run it, and which level of the memory hierarchy (HBM or L2) the data is read from. Our takeaway is that on modern GPUs like the B200, power capping can limit performance, but we can mitigate it by scheduling work with power in mind.

---

A lot of engineering effort goes into tuning GPU kernels. Even so, real workloads rarely reach the FLOP/s on the data sheet. **We found one reason is power: under heavy tensor-core load, the GPU hits its power cap and lowers its clock frequency.** In this post, we take a close look at how power capping kicks in on the B200, what it costs, and how we can mitigate the cost.

## Tensor cores can’t reach data-sheet FLOP/s unless the data is all zeros

We start by analyzing a simple kernel running Matrix Multiply-Accumulate (MMA) on tensor cores. As shown in the pseudocode below, each SM loads two small bf16 tiles once, then multiplies them repeatedly for a fixed time T, which we call an **MMA spike**. During this time, there is tensor-core work but no memory traffic. This is an idealized version of a long, GEMM-heavy workload, such as LLM training and the prefill phase in inference.

```
# the MMA spike, on all 148 SMs at the same time
A, B = bf16 tiles, random data (or all zeros)   # loaded once
C = 0
for T ms:                    # T = 20, 50, 100 or 500
    C += A @ B               # tensor-core matrix multiply
```

We run the kernel with two kinds of input:

- **Random data**, which has a random sign and mantissa in each bf16 value, with magnitudes between 0.5 and 1. These stand in for real weights and activations.
- **Zero data**, which sets every input to 0. This is used as a baseline for comparison.

The instructions and the amount of work are the same in both. Figure 1 shows the performance for each, for different spike durations T.

![Throughput of the MMA spike for zero and random data at spike lengths of 20, 50, 100 and 500 ms, against the 2.25 PFLOP/s data-sheet peak.](/assets/img/blog/2026-12-02-power-capping/throughput.png)

***Figure 1.** The bf16 throughput over the spike with different MMA spike durations, for zero and random data, compared with the data-sheet peak of 2.25 PFLOP/s.*

With zero data, the kernel reaches the data-sheet peak at every spike length, so the kernel itself is written correctly. However, with random data, throughput falls below the peak, and the longer the spike runs, the further it falls.

As others have [observed](https://www.thonking.ai/p/strangely-matrix-multiplications), **this gap is due to the drop in clock frequency.** Tensor-core throughput is proportional to the SM clock frequency. The 2.25 PFLOP/s on the data sheet assumes an SM clock of 1852 MHz, the maximum the B200 can hold when power is not a limiter. However, the board has a [1000 W power budget](https://images.nvidia.com/aem-dam/Solutions/documents/HGX-B200-PCF-Summary.pdf), meaning it cannot draw more than 1000 W. When it tries to, the GPU’s power management slows the SM clock until power is back under the limit. This is called **power capping**.

In Figure 1, **random data uses more power than zero data** because a chip uses power each time a transistor switches between 0 and 1 ([Chandrakasan et al., 1992](https://ieeexplore.ieee.org/document/126534)). Random data flips many bits every cycle, but zero data flips almost none.

In this case, MMA spikes on random data draw about 1300 W before the cap takes effect, while spikes on zero data draw under 600 W. (The limiter acts over a window of tens of milliseconds, so power can briefly exceed 1000 W before the clock comes down.)

In the following, we characterize this phenomenon in more detail.

## Observation 1: MMA operations drop SM clock frequency in two steps

During an MMA spike on random data, the clock drops in two steps: a small one right away and a large one after about 40 ms.

![SM clock over 250 ms for zero and random data: a 100 ms MMA spike followed by 150 ms of idle time.](/assets/img/blog/2026-12-02-power-capping/two_steps.png)

***Figure 2.** A timeline of SM clock frequency over 250 ms, covering a 100 ms MMA spike and 150 ms of idle time.*

Figure 2 tracks the SM clock through a 100 ms spike and the 150 ms of idle time that follows. For zero data (grey dashed line), after a brief initial dip, the clock holds at 1852 MHz during the spike because power never reaches the cap, then jumps back to the max clock the moment the spike ends.

The blue line shows tensor-core MMA on random data. After the same initial dip, its clock steps down twice during the spike, then needs about 100 ms to climb back afterward.

This explains Figure 1. A 20 ms spike sees only the first step, so it loses about 5%. A 100 ms spike spends most of its time after the second step and loses 10%.

## Observation 2: Longer MMA spikes require more time to recover

How fast the clock comes back depends on how long the spike ran. The clock recovers almost instantly after a short (20 ms) spike, but takes ~100 ms to fully recover from a longer one. Any work that runs during this recovery period runs at a slower SM clock.

![SM clock during and after MMA spikes of 20, 50 and 100 ms.](/assets/img/blog/2026-12-02-power-capping/recovery.png)

***Figure 3.** SM clock during and after MMA spikes of 20, 50, and 100 ms. Bars at the top mark each spike.*

Figure 3 compares MMA spikes of three durations:

- **20 ms spike (yellow).** The spike ends during the first step-down. The clock goes back to the max clock at once, in under 1 ms.
- **50 ms spike (blue).** The spike ends just after the second step-down starts. The clock needs 48 ms to return to 95% of the max clock, and about 104 ms to return fully.
- **100 ms spike (purple).** The clock is lower when the spike ends, but the climb back takes about as long: 61 ms to 95% and about 104 ms all the way.

What matters is whether the spike runs past the big step-down that comes ~40 ms into the spike. If a spike ends before the step-down, the clock recovers at once; if it ends after, recovery takes about 100 ms.

This means kernels that follow a long MMA spike will also be affected by the frequency drop, even if they don’t consume much power on their own.

## Observation 3: The frequency drop depends on the SM count

The 1000 W cap applies to the whole board, so the number of SMs running MMA sets how much power the GPU draws. We sweep the number of SMs that run a 500 ms spike from 96 to 148 and compare how the clock frequency changes in Figure 4.

![SM clock during a 500 ms MMA spike and the 500 ms after it, for 96 to 148 SMs running MMA.](/assets/img/blog/2026-12-02-power-capping/sm_count.png)

***Figure 4.** SM clock during a 500 ms MMA spike with random data and the 500 ms after it, by the number of SMs that run MMA. The legend gives the time each run needs after the spike to get back to 95% of the max clock.*

With 96 SMs, the spike stays under 1000 W, so the clock stays at its full-load level for the whole spike and returns to max as soon as the spike ends. Above that, however, each extra SM lowers the clock of all the SMs. The clock frequency drops as more SMs run MMA.

As a result, total MMA throughput grows much more slowly than the SM count. For example, **112 SMs deliver ~85% of the full GPU’s throughput with only ~76% of the SMs.** Also, a spike on fewer SMs leaves a smaller hangover for the next kernel.

## Observation 4: Not all work pays the same price for a lower SM clock

While the SM clock frequency stays low for a while after MMA spikes, not all work is affected equally. For example, loading data from HBM is barely affected, but loading from the L2 cache slows down. In Figure 5, we run MMA spikes for 100 ms, followed by a GEMV that reads data from either (a) HBM or (b) the L2 cache.

![SM clock and GEMV throughput after a 100 ms MMA spike, for a GEMV that reads from (a) HBM and (b) the L2 cache.](/assets/img/blog/2026-12-02-power-capping/gemv_after_spike.png)

***Figure 5.** A 100 ms MMA spike (shaded), followed by 200 ms of GEMV that reads data from (a) HBM and (b) L2 cache. Left axis: SM clock (MHz). Right axis: GEMV throughput (TB/s) after a random-data spike (solid) and a zero-data spike (dashed).*

- **HBM GEMV (a).** **The GEMV runs at almost full speed**, even though the SM clock starts about 15% low. The power cap lowers only the SM clock, and HBM runs on a separate clock, so HBM bandwidth is unaffected. Since this GEMV is limited by HBM bandwidth, its throughput is barely affected. But reading from HBM draws a lot of power, so the board stays near the cap and the SM clock creeps back slowly. It returns to max only when the GEMV stops, 200 ms after the spike.
- **L2 GEMV (b).** L2 runs on the SM clock ([Wang and Chu, 2017](https://arxiv.org/abs/1701.05308)), so this GEMV **starts about 15% slower and speeds up step by step** as the clock climbs. But it draws little power, so the limiter lets go as if the GPU were idle: the SM clock is back to max about 100 ms after the spike, while the GEMV is still running on every SM.

So the low clock after a spike hurts work that runs in the SM clock domain (compute, shared memory, L2), but not work that is bound by HBM bandwidth. However, HBM work draws more power, so the SM clock takes longer to recover.

## Lessons for system design

These observations suggest we should treat power as a shared resource, since power capping on the SM clock slows multiple components like tensor cores, SMEM, TMEM, and the L2 cache. More concretely:

1. **A kernel’s effect lingers after it ends:** A compute-heavy workload running for prolonged periods leaves the SM clock low, and it takes time to recover. Workloads running during this recovery can suffer from this lowered clock. So we can’t measure the cost of a heavy kernel in isolation. We should keep heavy phases short where possible, or choose what runs after them on purpose.
2. **Throughput doesn’t scale 1:1 with SMs under the cap:** In our experiments, 112 SMs can give nearly 85% of the total throughput under the cap, despite using only ~76% of SMs. Each extra SM above about 96 lowers the clock of all the others. So SM count is also a power knob. The SMs that add little MMA throughput may be worth more running other work.
3. **Data location determines a kernel’s power demand:** Reading from HBM draws a lot of power, but HBM has its own clock, so HBM-bound work barely slows with the SM clock, unlike L2-bound work. So HBM-bound work fits well in the window after a heavy phase, and L2-bound work fits well beside MMA.

### Toward codesign

Today the software and the limiter cannot work together. Prior work points to two gaps:

- Software clock control is too slow. [Velička et al.](https://arxiv.org/html/2502.20075v1) changed the SM clock through NVML which takes 5-23ms on average to land. That's about as long as the phases we measured.
- The controls are coarse and fixed. NVIDIA's power profiles apply to the whole GPU and are set once, when the job starts; they can't be changed while it runs ([arXiv 2510.03872](https://arxiv.org/pdf/2510.03872)).

If software could pass hints to the GPU's power controller, it could open up new optimizations. CPUs already work this way, as shown in the examples below:

- Software could provide hints to lower the SM clock early on while running HBM bound work so that we never hit the power cap and the MMA bound work running next does not suffer from a lowered clock in the recovery period. Linux already passes hints like this to the CPU: with [utilization clamping](https://docs.kernel.org/scheduler/sched-util-clamp.html), each task can set a floor or a ceiling on the performance it needs, and the CPU frequency follows.
- The B200's SMs are split into several clock domains, but under a sustained cap the hardware lowers them all by the same amount. If software could mark some groups as high priority, the cap could take its cut from SMs running work that barely depends on the clock. CPUs already do this: with [Intel's Speed Select Technology](https://docs.kernel.org/admin-guide/pm/intel-speed-select.html), software assigns cores to priority classes, and the low-priority cores lose frequency first under a power limit.
- The power budget could also be split between memory and compute. NVIDIA already moves power from the L2 cache to the SMs with [vboost](https://developer.nvidia.com/blog/nvidia-sets-new-generative-ai-performance-and-scale-records-in-mlperf-training-v4-0/), but it is one setting for the whole GPU, fixed for the job. If software could set this split per phase, GEMM-heavy phases could give more power to the SMs, and memory-bound phases more to L2 and HBM. Linux allows setting the frequency of the uncore separately from the cores ([kernel docs](https://docs.kernel.org/admin-guide/pm/intel_uncore_frequency_scaling.html)).

## Case study: Colocating MMA with L2-bound work

These lessons suggest a tradeoff: give MMA fewer SMs so it can run at a higher clock, and use the SMs it gives up for L2-bound work at the same time. As a case study, let’s consider a job made of a fixed amount of MMA work and a fixed amount of L2 GEMV work. We can run this in two ways:

- **Sequential.** MMA on all 148 SMs, then the L2 GEMV on all 148 SMs.
- **Colocated.** MMA on N SMs and the L2 GEMV on the other 148 − N, at the same time.

![Two schedules for the same work: sequential (MMA on all SMs, then the L2 GEMV on all SMs) and colocated (MMA on N SMs and the L2 GEMV on the rest, at the same time).](/assets/img/blog/2026-12-02-power-capping/coloc_schematic.png)

***Figure 6.** Colocation strategy for MMA and L2-bound work.*

We run each schedule with random data and with zero data. Zero data never reaches the cap, so it shows what each schedule does without the cap.

![Total time and MMA SM clock by the number of SMs that run MMA, from 64 to 148.](/assets/img/blog/2026-12-02-power-capping/coloc_sweep.png)

***Figure 7.** The same MMA and L2 GEMV work, by the number of SMs that run MMA (the others run the L2 GEMV); 148 is the sequential schedule. Left: total time, split into the time without the cap (grey, zero data) and the extra time the cap adds (red, random minus zero data). Right: the SM clock of the MMA SMs with random data; the dashed line is the clock with zero data.*

**Without the cap, no split helps.** With zero data, the sequential schedule is faster than any colocation strategy. Both kernels are limited by the SMs themselves. Each SM adds the same MMA throughput and the same L2 GEMV throughput. So, at a fixed clock, the job needs the same SM time regardless of how it is split, and taking SMs from one kernel slows it by exactly what the other gains.

**With the cap, the split matters.** Power capping increases latency by 124 ms for the sequential schedule, but by only 64–79 ms when MMA runs on 64 to 96 SMs. The right panel shows why: fewer MMA SMs draw less power, so the limiter pulls the clock down less, and least of all at 96 SMs. Each MMA SM then does about 11% more work per millisecond, which more than makes up for having fewer of them.

**How many SMs should we give to MMA?** Giving MMA more than 96 SMs brings the limiter back, and the total time moves back toward sequential. Giving it fewer does not help either: the clock rises no further, so MMA simply has fewer SMs, and the job takes longer (978 ms).

The best split puts MMA on about 96 SMs and finishes 5.4% sooner than the sequential schedule. This is the point Figure 4 predicts. About 96 SMs is the most MMA can use on its own while staying under the 1000 W budget. With the L2 GEMV added beside it, the limiter still acts, but less than at any other split. Past that point, every extra MMA SM costs clock speed on all the others; below it, MMA gives up SMs and gains no clock in return.

---

## Try it yourself

The kernels, the test harness, and the analysis scripts for every figure in this post are at [github.com/garv901/b200-power-limits](https://github.com/garv901/b200-power-limits). This analysis is for B200 GPUs.

## What’s next?

In this study, we inspect power capping on one GPU with synthetic kernels. Next, we want to see how far these results carry.

- **Other hardware:** How does power capping affect performance on AMD GPUs, TPUs, and Trainium?
- **Real workloads:** How much throughput does the cap take from real training or inference workloads?
- **Reclaiming it in production:** Where can SM splits, partner choice, and work order win back performance in real systems?
- **Tooling:** Can we expose power and clock behavior to profilers, runtimes, and compilers so they can use it as a hint when placing work?

---

## Citation

If you find this work useful, please cite it.

```bibtex
@misc{ghai2026powercap,
  title        = {The Missing Term in Speed of Light: Power Capping on Modern GPUs},
  author       = {Garv Ghai and Keisuke Kamahori and Dedong Xie and Shihang Li and Baris Kasikci},
  year         = {2026},
  month        = dec,
  howpublished = {\url{https://syfi.cs.washington.edu/blog/2026-12-02-power-capping/}}
}
```
