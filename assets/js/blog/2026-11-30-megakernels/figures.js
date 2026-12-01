// Animated timeline figures for the megakernels post
// (styles in assets/css/blog/2026-11-30-megakernels/figures.css).
//
// Usage in the post:
//   <div class="mkf" data-mkf="plugin"><img src="...plugin.png" alt="..."></div>
//   <div class="mkf" data-mkf="dnc"><img src="...dnc.png" alt="..."></div>
//   <script src="/assets/js/blog/2026-11-30-megakernels/figures.js" defer></script>
//
// The <img> is the fallback for readers without JavaScript; the script replaces it.
// Both figures are illustrative timelines, not exact replays of a log. Time runs 0..100 and plays
// on its own; the buttons step between events. ?mkf-plugin=<t>&mkf-dnc=<t> freezes a figure at
// time t (used to render the fallback PNGs).
(function () {
  'use strict';

  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const params = new URLSearchParams(window.location.search);
  const NS = 'http://www.w3.org/2000/svg';
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));

  const ICON = {
    prev: '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M10.5 3 5 8l5.5 5z"/></svg>',
    next: '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M5.5 3 11 8l-5.5 5z"/></svg>',
    play: '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M4.5 2.5v11l9-5.5z"/></svg>',
    pause: '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M4 2.5h3v11H4zM9 2.5h3v11H9z"/></svg>',
  };
  const ROLE_NAME = { plan: 'Planner', work: 'Worker', prof: 'Profiler', judge: 'Judge', merge: 'Combiner' };
  const BADGE = { ok: '✓', kill: '✕', park: '‖' };

  // ------------------------------------------------------------------------------------------
  // Figure 2: the general VibeSys loop.
  // bars: { lane, s, e, label, ret: 'ok' | 'kill' | 'park', tag }
  // actions: { t, label, kind: 'promote' | 'stop' | 'park' | undefined }
  const PLUGIN = {
    cmd: '/vibesys:optimize dense-step-qwen3-06b-b1-s128 --fanout 3',
    lanes: [['plan', 'planner'], ['work', 'worker'], ['work', 'worker'], ['work', 'worker'], ['prof', 'profiler'], ['judge', 'judge'], ['merge', 'combiner']],
    bars: [
      { lane: 4, s: 2, e: 10, label: 'profile', tag: 'baseline' },
      { lane: 0, s: 3, e: 11, label: 'plan', tag: '3 plans' },
      { lane: 1, s: 14, e: 37, label: 'plan 1', ret: 'ok', tag: 'faster' },
      { lane: 2, s: 15, e: 26, label: 'plan 2', ret: 'kill', tag: 'no gain' },
      { lane: 3, s: 16, e: 50, label: 'plan 3', ret: 'ok', tag: 'faster' },
      { lane: 0, s: 28, e: 35, label: 'plan', tag: 'plan 4' },
      { lane: 2, s: 37, e: 61, label: 'plan 4', ret: 'ok', tag: 'faster' },
      { lane: 5, s: 39, e: 46, label: 'review', ret: 'ok', tag: 'pass' },
      { lane: 4, s: 49, e: 57, label: 'profile' },
      { lane: 1, s: 58, e: 82, label: 'plan 5', ret: 'park', tag: 'small gain' },
      { lane: 6, s: 63, e: 76, label: 'merge 3 + 4', ret: 'ok', tag: 'merged' },
      { lane: 5, s: 78, e: 86, label: 'review', ret: 'ok', tag: 'pass' },
      { lane: 3, s: 59, e: 100, label: 'plan 6' },
      { lane: 0, s: 89, e: 96, label: 'plan' },
    ],
    actions: [
      { t: 12, label: 'fund plans 1–3' },
      { t: 27, label: 'stop plan 2', kind: 'stop' },
      { t: 36, label: 'fund plan 4' },
      { t: 38.5, label: 'send to judge' },
      { t: 47.5, label: 'promote plan 1', kind: 'promote' },
      { t: 62, label: 'combine 3 + 4' },
      { t: 77.5, label: 'send to judge' },
      { t: 83.5, label: 'park plan 5', kind: 'park' },
      { t: 87.5, label: 'promote', kind: 'promote' },
    ],
    promos: [[47.5, ''], [87.5, '']],
    events: [
      [0, 'You start the run with one command. Your Claude Code session becomes the <b>lead</b>. It plans and coordinates but never writes code.', 0],
      [2, 'The lead spawns <b>subagents</b>, each a separate Claude Code agent with a fresh context. A planner proposes plans, and a profiler measures the starting point.', 8],
      [12, 'The lead funds three plans and spawns a <b>worker</b> for each. They run in parallel, each in its own git worktree.', 20],
      [26, 'Plan 2 reports no gain, so the lead stops it.', 29.5],
      [37, 'Plan 1 comes back faster, so the lead sends it to a <b>judge</b> that did not write the code.', 41],
      [46, 'The judge passes it, and the lead promotes it to the result branch.', 50],
      [61, 'Plans 3 and 4 each help a little, so the lead has a <b>combiner</b> merge them.', 67],
      [82, 'Plan 5 gains less than predicted, so the lead parks it.', 85],
      [86, 'The merged candidate passes review, and the lead promotes it. The loop goes on until the budget runs out.', 93],
    ],
  };

  // ------------------------------------------------------------------------------------------
  // Figure 3: divide and conquer, loosely following the dense Qwen3-0.6B run on B300.
  // The breakdown on top is one decode step inside the megakernel, in µs summed over 28 layers.
  const PH = [
    { id: 'qkv', name: 'QKV', c: '#e5682f', grp: 'matvec' },
    { id: 'attn', name: 'attention', c: '#7a5ae0', grp: 'attn' },
    { id: 'oproj', name: 'O-proj', c: '#e5682f', grp: 'matvec' },
    { id: 'gateup', name: 'gate/up', c: '#e5682f', grp: 'matvec' },
    { id: 'down', name: 'down', c: '#e5682f', grp: 'matvec' },
    { id: 'lmhead', name: 'LM head', c: '#1d7f48', grp: 'lmhead' },
  ];
  const MAP1 = { qkv: 156, attn: 291, oproj: 153, gateup: 193, down: 210, lmhead: 97, sync: 6 };
  const MAP2 = { qkv: 115, attn: 164, oproj: 83, gateup: 145, down: 113, lmhead: 50, sync: 3 };
  const MAP3 = { qkv: 100, attn: 150, oproj: 70, gateup: 100, down: 95, lmhead: 50, sync: 3 };
  const DNC = {
    cmd: '/vibesys:optimize dense-step-qwen3-06b-b1-s128 --megakernel-divide-and-conquer',
    lanes: [['prof', 'profiler'], ['work', 'worker'], ['work', 'worker'], ['work', 'worker'], ['merge', 'combiner'], ['judge', 'judge']],
    bars: [
      { lane: 1, s: 2, e: 11, label: 'first kernel', ret: 'ok', tag: '1.185 ms' },
      { lane: 0, s: 13, e: 21, label: 'time phases', tag: 'breakdown' },
      { lane: 1, s: 24, e: 45, label: 'optimize attention', c: '#7a5ae0', ret: 'ok' },
      { lane: 2, s: 24, e: 40, label: 'mat-vec phases', c: '#e5682f', ret: 'ok' },
      { lane: 3, s: 25, e: 48, label: 'cheaper barriers', c: '#2856d6', ret: 'ok' },
      { lane: 4, s: 50, e: 56, label: 'glue', ret: 'ok', tag: 'one kernel' },
      { lane: 5, s: 57.5, e: 63, label: 'review', ret: 'ok', tag: 'pass' },
      { lane: 0, s: 66, e: 72, label: 're-map', tag: 'breakdown' },
      { lane: 1, s: 75, e: 87, label: 'attention', c: '#7a5ae0', ret: 'park' },
      { lane: 2, s: 75, e: 85, label: 'gate/up', c: '#e5682f', ret: 'ok' },
      { lane: 3, s: 76, e: 100, label: 'TMA prefetch', c: '#2856d6' },
      { lane: 4, s: 88, e: 92, label: 'glue', ret: 'ok' },
      { lane: 5, s: 92.5, e: 96.5, label: 'review', ret: 'ok' },
    ],
    actions: [
      { t: 12, label: 'map the kernel' },
      { t: 22.5, label: 'assign parts' },
      { t: 49, label: 'glue accepted parts' },
      { t: 56.5, label: 'send to judge' },
      { t: 64.5, label: 'promote', kind: 'promote' },
      { t: 73.5, label: 'assign parts' },
      { t: 87.5, label: 'park', kind: 'park' },
      { t: 97.5, label: 'promote', kind: 'promote' },
    ],
    promos: [[64.5, ''], [97.5, '']],
    breakdown: {
      scale: 1300,
      keys: [
        { t: 0, mode: 'empty' },
        // zig: how much neighboring phases overlap (0 = separated by full grid barriers)
        { t: 11, mode: 'mono', map: MAP1, lat: '1.185 ms', zig: 0 },
        { t: 21, mode: 'phases', map: MAP1, lat: '1.185 ms', zig: 0 },
        { t: 64.5, mode: 'phases', map: MAP2, lat: '0.651 ms', zig: 0.55 },
        { t: 97.5, mode: 'phases', map: MAP3, lat: '0.544 ms', zig: 1 },
      ],
      // the lead hands parts of the breakdown to workers: [from, to, at, targets: [[part, lane]]]
      assign: [
        { from: 21.5, to: 48, at: 22.5, targets: [['attn', 1], ['matvec', 2], ['sync', 3]] },
        { from: 72.5, to: 87, at: 73.5, targets: [['attn', 1], ['gateup', 2], ['sync', 3]] },
      ],
    },
    events: [
      [0, 'Your Claude Code session becomes the <b>lead</b>, which never writes code itself. It first has a <b>worker</b> write a correct one-launch kernel.', 8],
      [11, 'The first kernel passes its check at 1.185 ms. The lead asks a <b>profiler</b> to time each phase inside the launch.', 16],
      [21, 'The profiler returns the breakdown of one step (top). The lead asks one worker to optimize attention, one the matrix-vector phases, and one the barriers between phases.', 31],
      [40, 'Workers report back. A part is accepted only if it passes the check and shrinks its own phase without slowing the others.', 46],
      [49, 'The lead has a <b>combiner</b> glue the accepted parts into one kernel and a <b>judge</b> review it.', 59],
      [64.5, 'It measures faster, so the lead promotes it, and the step drops to 0.651 ms. With cheaper barriers, some SMs start the next phase while others are still finishing the previous one (stepped edges).', 68.5],
      [73.5, 'With the new breakdown, the lead assigns the next round of parts.', 80],
      [87, 'A change that only moves the wait to another phase is parked. The rest is glued, reviewed, and promoted.', 90.5],
      [97.5, 'Each promotion shrinks the phases and lets them overlap more. For example, while 16 SMs run attention, the other SMs already load weights for the next phase. In the real run, 11 promotions took the step to 0.487 ms.', 100],
    ],
  };

  // ------------------------------------------------------------------------------------------
  // Below this container width the figure switches to a compact layout: a narrower canvas with
  // larger text, so it fits a phone screen without sideways scrolling and stays readable.
  const COMPACT_BELOW = 620;

  function build(root, cfg, key, startIdx) {
    const compact = root.clientWidth > 0 && root.clientWidth < COMPACT_BELOW;
    root.classList.toggle('mkf-compact', compact);
    // Text-width estimates are per font size (about 0.6 em per character in the mono font).
    const FS = compact ? { lab: 14, chip: 13.5, bar: 13.5, seg: 13.5 } : { lab: 11.5, chip: 10.5, bar: 11, seg: 10.5 };
    const cw = (str, fs) => str.length * fs * 0.6;
    const W = compact ? 440 : 860, L = compact ? 96 : 158, R = compact ? 8 : 18, PW = W - L - R;
    const X = (t) => L + (t / 100) * PW;
    let y = 4;
    const BD = cfg.breakdown ? { y: y + 2, h: compact ? 46 : 40, bands: 2 } : null; // top / bottom half of the SMs
    if (BD) y += compact ? 80 : 76;
    // The lead's decisions stay on screen once made (newest highlighted, older ones muted), so every
    // chip gets a fixed spot: centered on its moment, moved up a row if it would touch another chip.
    // The compact layout shows only the newest decision, so every chip sits on one row.
    const CHIP_H = compact ? 21 : 17, ROW_GAP = 21;
    const layout = [];
    cfg.actions.forEach((a) => {
      const w = cw(a.label, FS.chip) + 14;
      const x = clamp(X(a.t) - w / 2, L, L + PW - w);
      let row = 0;
      while (!compact && layout.some((p) => p.row === row && x < p.x + p.w + 6 && p.x < x + w + 6)) row += 1;
      layout.push({ a, w, x, row });
    });
    const rows = layout.reduce((m, p) => Math.max(m, p.row + 1), 1);
    const chipY = y + 2 + (rows - 1) * ROW_GAP;
    const LEAD = { top: y, chipY, line: chipY + CHIP_H + 13 };
    y = LEAD.line + 18;
    const GRP = y + 2;
    y += compact ? 22 : 28;
    const PITCH = compact ? 30 : 28, BAR_H = compact ? 24 : 21;
    const TXT = compact ? 17 : 14.5; // text baseline inside a bar or lane
    const laneY = (i) => y + i * PITCH;
    const AXIS = laneY(cfg.lanes.length) + 6;
    const H = AXIS + (compact ? 14 : 12);

    root.innerHTML =
      `<div class="mkf-you"><span class="lab">You run</span><code><span class="p">&gt; </span>${cfg.cmd}</code></div>` +
      '<div class="mkf-scroll"></div>';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'Timeline of the lead agent and its subagents');
    root.querySelector('.mkf-scroll').appendChild(svg);

    // Writes to the DOM only when a value changes, which keeps each frame cheap on phones.
    const show = (e, on) => { if (e.__on !== on) { e.__on = on; e.style.display = on ? '' : 'none'; } };
    const el = (tag, attrs, parent) => {
      const e = document.createElementNS(NS, tag);
      for (const a in attrs) e.setAttribute(a, attrs[a]);
      (parent || svg).appendChild(e);
      return e;
    };
    const text = (x, ty, str, attrs, parent) => {
      const t = el('text', { x, y: ty, ...attrs }, parent);
      t.textContent = str;
      return t;
    };
    const arrowHead = (x, yy, dir) => (dir > 0
      ? `M${x - 4.5},${yy - 7} L${x + 4.5},${yy - 7} L${x},${yy} Z`
      : `M${x - 4.5},${yy + 7} L${x + 4.5},${yy + 7} L${x},${yy} Z`);

    // ---- static frame
    const LX = L - (compact ? 10 : 14); // right edge of the row labels
    text(LX, LEAD.line - 3, compact ? 'lead' : 'lead agent', { 'text-anchor': 'end', class: 'row-lab strong' });
    if (!compact) text(LX, LEAD.line + 11, 'your Claude Code session', { 'text-anchor': 'end', class: 'row-sub' });
    text(LX, GRP + (compact ? 8 : 10), 'subagents', { 'text-anchor': 'end', class: 'row-lab strong' });
    if (!compact) text(LX, GRP + 23, 'Claude Code agents', { 'text-anchor': 'end', class: 'row-sub' });
    cfg.lanes.forEach(([role, name], i) => {
      const g = el('g', { class: `r-${role}` });
      text(LX, laneY(i) + TXT, name, { 'text-anchor': 'end', class: 'row-lab' }, g);
      el('circle', { cx: LX - cw(name, FS.lab) - 8, cy: laneY(i) + BAR_H / 2, r: compact ? 4 : 3.5, class: 'role-dot' }, g);
      el('rect', { x: L, y: laneY(i), width: PW, height: BAR_H, rx: 3, class: 'lane' });
    });
    text(L + PW, AXIS + (compact ? 10 : 8), 'time →', { class: 'axis-lab', 'text-anchor': 'end' });

    // ---- breakdown of the megakernel (figure 3)
    let bd = null;
    if (BD) {
      const B = cfg.breakdown;
      if (compact) {
        text(LX, BD.y + 17, 'kernel', { 'text-anchor': 'end', class: 'row-lab strong' });
      } else {
        text(LX, BD.y + 12, 'the megakernel', { 'text-anchor': 'end', class: 'row-lab strong' });
        text(LX, BD.y + 26, 'one decode step', { 'text-anchor': 'end', class: 'row-sub' });
        text(LX, BD.y + 39, 'two halves of the SMs', { 'text-anchor': 'end', class: 'row-sub' });
      }
      text(L, BD.y + BD.h + (compact ? 16 : 14), compact ? 'time in one step →' : 'time inside one step, by phase →', { class: 'axis-lab' });
      const empty = el('g', { class: 'empty' });
      el('rect', { x: L, y: BD.y, width: PW * 0.85, height: BD.h, rx: 4 }, empty);
      text(L + 10, BD.y + (compact ? 22 : 19), 'no kernel yet', {}, empty);
      const mono = el('g', { class: 'mono' });
      const monoRect = el('rect', { x: L, y: BD.y, height: BD.h, rx: 4 }, mono);
      text(L + 10, BD.y + (compact ? 22 : 19), compact ? 'one launch' : 'one kernel launch, not yet broken down', {}, mono);
      const segs = PH.map((p) => {
        const g = el('g', { class: 'seg', style: `--c:${p.c}` });
        const r = el('path', {}, g);
        const t = text(0, BD.y + BD.h / BD.bands - 6, p.name, {}, g);
        return { p, g, r, t };
      });
      // the boundary between two phases: a straight line while every SM waits at a grid barrier,
      // a stepped line once one half of the SMs moves on to the next phase before the other
      const syncs = PH.slice(1).map(() => el('path', { class: 'sync' }));
      // the step's latency follows the end of the breakdown; in the compact layout it sits under the
      // row label instead, where it always fits
      const lat = compact
        ? text(LX, BD.y + 37, '', { class: 'lat', 'text-anchor': 'end' })
        : text(0, BD.y + 20, '', { class: 'lat' });
      const zigNote = text(L + PW, BD.y + BD.h + 14, 'a stepped boundary means half the SMs start the next phase early', { class: 'axis-lab', 'text-anchor': 'end' });
      const curves = [];
      B.assign.forEach((a) => a.targets.forEach(([part, lane]) => {
        const color = part === 'attn' ? '#7a5ae0' : part === 'sync' ? '#2856d6' : '#e5682f';
        curves.push({ a, part, lane, path: el('path', { class: 'assign', style: `--c:${color}` }) });
      }));
      bd = { B, empty, mono, monoRect, segs, syncs, lat, curves, zigNote };
    }

    // ---- live layers: spawn arrows, return arrows, bars, lead line, chips
    const lowG = el('g', {});
    el('line', { x1: X(0), x2: X(100), y1: LEAD.line, y2: LEAD.line, class: 'lead-line' });
    const barG = el('g', {});
    const topG = el('g', {});

    const bars = cfg.bars.map((b) => {
      const role = cfg.lanes[b.lane][0];
      const by = laneY(b.lane);
      const style = b.c ? `--c:${b.c}` : '';
      const sp = el('g', { class: `spawn r-${role}`, style }, lowG);
      const spLine = el('line', { x1: X(b.s), x2: X(b.s), y1: LEAD.line }, sp);
      const spHead = el('path', {}, sp);
      const tick = el('circle', { cx: X(b.s), cy: LEAD.line, r: 3, class: 'lead-tick' }, topG);
      let rt = null;
      if (b.ret) {
        rt = el('g', { class: `ret ${b.ret}` }, lowG);
        rt.line = el('line', { x1: X(b.e), x2: X(b.e), y1: by }, rt);
        rt.head = el('path', {}, rt);
      }
      const g = el('g', { class: `bar r-${role}`, style }, barG);
      const rect = el('rect', { x: X(b.s) + 0.5, y: by + 0.5, height: BAR_H - 1, rx: 3 }, g);
      const label = text(X(b.s) + 6, by + TXT, b.label, {}, g);
      let badge = null;
      if (b.ret) {
        badge = el('g', { class: `badge ${b.ret}` }, topG);
        el('circle', { cx: X(b.e), cy: by + BAR_H / 2, r: compact ? 8.5 : 7 }, badge);
        text(X(b.e), by + BAR_H / 2 + (compact ? 4 : 3.5), BADGE[b.ret], { 'text-anchor': 'middle' }, badge);
      }
      // the compact layout leaves the short result notes to the caption
      const tag = b.tag && !compact ? text(X(b.e) + (b.ret ? 11 : 5), by + TXT, b.tag, { class: 'tag' }, topG) : null;
      return { b, by, sp, spLine, spHead, tick, rt, g, rect, label, badge, tag };
    });

    const leaderG = el('g', {}, topG); // under every chip, so an opaque chip hides lines behind it
    const chipG = el('g', {}, topG);
    const chips = layout.map(({ a, w, x, row }) => {
      const cy = LEAD.chipY - row * ROW_GAP;
      const g = el('g', { class: `chip ${a.kind || ''}` }, chipG);
      const anchorX = clamp(X(a.t), x + 8, x + w - 8);
      const leader = el('line', { x1: anchorX, y1: cy + CHIP_H, x2: X(a.t), y2: LEAD.line, class: 'leader' }, leaderG);
      el('rect', { x, y: cy, width: w, height: CHIP_H, rx: 8.5 }, g);
      text(x + w / 2, cy + (compact ? 15 : 12), a.label, { 'text-anchor': 'middle' }, g);
      return { a, g, leader };
    });
    const promos = cfg.promos.map(([t, label]) => {
      const g = el('g', { class: 'promo' }, topG);
      el('circle', { cx: X(t), cy: LEAD.line, r: compact ? 9 : 8 }, g);
      text(X(t), LEAD.line + (compact ? 4 : 3.5), '↑', { 'text-anchor': 'middle' }, g);
      const lab = label ? text(clamp(X(t), L + 30, L + PW - 30), LEAD.promoY, label, { 'text-anchor': 'middle', class: 'promo-lab' }, topG) : null;
      return { t, g, lab };
    });


    // ---- legend, caption, controls
    const legend = document.createElement('div');
    legend.className = 'mkf-legend';
    const roles = Array.from(new Set(cfg.lanes.map(([r]) => r)));
    legend.innerHTML = roles.map((r) => `<span class="r-${r}"><i></i>${ROLE_NAME[r]}</span>`).join('') +
      '<span><em>↓</em>lead spawns a subagent</span><span><em>↑</em>subagent reports back</span>' +
      '<span><b style="background:var(--good)">↑</b>promoted to the result branch</span>';
    root.appendChild(legend);
    const foot = document.createElement('div');
    foot.className = 'mkf-foot';
    foot.innerHTML = '<div class="mkf-cap" aria-live="polite"></div>' +
      `<button class="mkf-btn" data-a="prev" aria-label="Previous event">${ICON.prev}</button>` +
      `<button class="mkf-btn" data-a="play" aria-label="Pause">${ICON.pause}</button>` +
      `<button class="mkf-btn" data-a="next" aria-label="Next event">${ICON.next}</button>`;
    root.appendChild(foot);
    const cap = foot.querySelector('.mkf-cap');
    const playBtn = foot.querySelector('[data-a="play"]');
    // Reserve the height of the tallest caption at the current width, so the text below the figure
    // does not move while captions change.
    const fitCaption = () => {
      const probe = cap.cloneNode();
      probe.removeAttribute('aria-live');
      probe.style.cssText = `position:absolute;visibility:hidden;left:0;top:0;min-height:0;width:${cap.clientWidth}px`;
      foot.appendChild(probe);
      let m = 0;
      cfg.events.forEach((e) => { probe.innerHTML = e[1]; m = Math.max(m, probe.offsetHeight); });
      probe.remove();
      cap.style.minHeight = `${Math.ceil(m)}px`;
    };
    fitCaption();

    let shown = null;
    const setCaption = (html, instant) => {
      if (html === shown) return;
      shown = html;
      if (instant || reduced) { cap.innerHTML = html; return; }
      cap.classList.add('is-out');
      setTimeout(() => { cap.innerHTML = html; cap.classList.remove('is-out'); }, 200);
    };

    // ---- breakdown geometry at time t
    // When a promotion changes the breakdown, it shrinks over SHRINK_MS of wall-clock time,
    // independent of how fast the timeline itself is moving.
    const SHRINK_MS = 1800;
    let bdKey = -1, bdStart = -Infinity;
    const bdBusy = () => bd && performance.now() - bdStart < SHRINK_MS;
    function breakdownAt(t, instant) {
      const keys = bd.B.keys;
      let k = 0;
      for (let i = 0; i < keys.length; i++) if (keys[i].t <= t) k = i;
      if (k !== bdKey) {
        bdStart = !instant && bdKey !== -1 && k === bdKey + 1 ? performance.now() : -Infinity;
        bdKey = k;
      }
      const cur = keys[k], prev = keys[Math.max(0, k - 1)];
      const e = clamp((performance.now() - bdStart) / SHRINK_MS);
      const u = prev.map && cur.map && cur.map !== prev.map ? e * e * (3 - 2 * e) : 1;
      const val = (id) => (prev.map && cur.map && cur.map !== prev.map ? prev.map[id] + (cur.map[id] - prev.map[id]) * u : (cur.map || {})[id] || 0);
      const zig = (prev.zig || 0) + ((cur.zig || 0) - (prev.zig || 0)) * u;
      return { mode: cur.mode, lat: cur.lat, val, zig };
    }

    function render(t, instant) {
      bars.forEach((o) => {
        const { b, by } = o;
        // spawn arrow, drawn down from the lead just before the bar starts
        const ps = clamp((t - (b.s - 1.4)) / 1.4);
        const sv = t >= b.s - 1.4;
        show(o.sp, sv);
        show(o.tick, sv);
        const y2 = LEAD.line + 6 + ps * (by - LEAD.line - 6);
        o.spLine.setAttribute('y2', y2);
        o.spHead.setAttribute('d', ps > 0.1 ? arrowHead(X(b.s), y2, 1) : '');
        o.sp.classList.toggle('done', t > b.s + 4);
        // the bar grows while the subagent works
        const on = t >= b.s;
        show(o.g, on);
        const w = Math.max(0, X(Math.min(t, b.e)) - X(b.s) - 1);
        o.rect.setAttribute('width', w);
        show(o.label, cw(b.label, FS.bar) + 10 <= w);
        o.g.classList.toggle('on', on && t < b.e);
        o.g.classList.toggle('done', t >= b.e);
        // the result goes back up to the lead
        const done = t >= b.e;
        if (o.rt) {
          const pr = clamp((t - b.e) / 1.4);
          show(o.rt, done);
          const ry = by - pr * (by - LEAD.line - 6);
          o.rt.line.setAttribute('y2', ry);
          o.rt.head.setAttribute('d', pr > 0.1 ? arrowHead(X(b.e), ry, -1) : '');
          o.rt.classList.toggle('done', t > b.e + 6);
        }
        if (o.badge) show(o.badge, done);
        if (o.tag) show(o.tag, done && t < b.e + 12);
      });

      let newest = -1;
      chips.forEach((c, i) => { if (t >= c.a.t) newest = i; });
      chips.forEach((c, i) => {
        const shown = compact ? i === newest : i <= newest;
        show(c.g, shown);
        show(c.leader, shown);
        c.g.classList.toggle('old', shown && i < newest);
        c.leader.classList.toggle('old', shown && i < newest);
      });
      promos.forEach((p) => {
        show(p.g, t >= p.t);
        if (p.lab) show(p.lab, t >= p.t);
      });

      if (bd) {
        const g = breakdownAt(t, instant);
        show(bd.empty, g.mode === 'empty');
        show(bd.mono, g.mode === 'mono');
        const scale = (v) => (v / bd.B.scale) * PW;
        let x = L, total = 0;
        const anchors = {};
        const active = bd.B.assign.filter((a) => t >= a.from && t < a.to);
        const tgt = new Set(active.flatMap((a) => a.targets.map(([p]) => p)));
        // The bar is time (across) by SMs (down: top half, bottom half). With full grid barriers
        // (zig 0) both halves switch phase at the same moment: a straight boundary. As phases
        // overlap (zig -> 1), the top half moves on first: the boundary becomes a step.
        // Each boundary steps differently: where the step sits (f, fraction of the height) and how far
        // apart the two halves switch (d). The top half always moves on to the next phase first (dir 1).
        const D = 9 * g.zig;
        const STEP = [
          { f: 0.3, d: 1.0, dir: 1 },    // QKV | attention
          { f: 0.4, d: 1.3, dir: 1 },    // attention | O-proj
          { f: 0.62, d: 0.6, dir: 1 },   // O-proj | gate/up
          { f: 0.72, d: 1.3, dir: 1 },   // gate/up | down
          { f: 0.58, d: 0.8, dir: 1 },   // down | LM head
        ];
        // [x of the top half, x of the bottom half, y of the step] for boundary i at bx
        const edge = (bx, i) => {
          const st = STEP[i % STEP.length];
          const off = D * st.d * st.dir;
          return [bx - off, bx + off, BD.y + st.f * BD.h];
        };
        const xs = [];
        bd.segs.forEach((s, i) => {
          const w = scale(g.val(s.p.id));
          xs.push([x, w]);
          anchors[s.p.id] = x + w / 2;
          (anchors[`grp:${s.p.grp}`] = anchors[`grp:${s.p.grp}`] || []).push(x + w / 2);
          x += w;
          total += g.val(s.p.id);
          if (i < bd.syncs.length) {
            const [xt, xb, ys] = edge(x, i);
            const sp = bd.syncs[i];
            show(sp, g.mode === 'phases');
            sp.setAttribute('d', `M${xt.toFixed(1)},${BD.y - 3} V${ys.toFixed(1)} H${xb.toFixed(1)} V${BD.y + BD.h + 3}`);
            sp.classList.toggle('tgt', tgt.has('sync'));
            anchors.sync = anchors.sync || x;
          }
        });
        const last = bd.segs.length - 1;
        const top = BD.y, bot = BD.y + BD.h;
        bd.segs.forEach((s, i) => {
          const [x0, w] = xs[i];
          const L0 = i === 0 ? [x0, x0, (top + bot) / 2] : edge(x0, i - 1);
          const R0 = i === last ? [x0 + w, x0 + w, (top + bot) / 2] : edge(x0 + w, i);
          const pts = [[L0[0], top], [L0[0], L0[2]], [L0[1], L0[2]], [L0[1], bot],
            [R0[1], bot], [R0[1], R0[2]], [R0[0], R0[2]], [R0[0], top]];
          show(s.g, g.mode === 'phases');
          s.r.setAttribute('d', `M${pts.map(([px, py]) => `${px.toFixed(1)},${py.toFixed(1)}`).join(' L')} Z`);
          // the label goes in the top or bottom half, whichever is clear of the steps and wider
          const fL = i === 0 ? null : (L0[2] - top) / BD.h, fR = i === last ? null : (R0[2] - top) / BD.h;
          const opts = [];
          const yTop = top + (compact ? 17 : 14), yBot = bot - (compact ? 7 : 6);
          if (g.zig < 0.05) opts.push({ y: yTop, l: L0[0], r: R0[0] }); // straight lines: all on top
          else if ((fL === null || fL >= 0.45) && (fR === null || fR >= 0.45)) opts.push({ y: yTop, l: L0[0], r: R0[0] });
          if (g.zig >= 0.05 && (fL === null || fL <= 0.55) && (fR === null || fR <= 0.55)) opts.push({ y: yBot, l: L0[1], r: R0[1] });
          if (!opts.length) opts.push({ y: yTop, l: Math.max(L0[0], L0[1]), r: Math.min(R0[0], R0[1]) });
          const o = opts.reduce((a, b) => (b.r - b.l > a.r - a.l ? b : a));
          s.t.setAttribute('x', o.l + 6);
          s.t.setAttribute('y', o.y);
          show(s.t, cw(s.p.name, FS.seg) + 10 <= o.r - o.l);
          s.g.classList.toggle('tgt', tgt.has(s.p.id) || tgt.has(s.p.grp));
        });
        show(bd.zigNote, !compact && g.mode === 'phases' && g.zig > 0.2);
        bd.monoRect.setAttribute('width', scale(MAP1.qkv + MAP1.attn + MAP1.oproj + MAP1.gateup + MAP1.down + MAP1.lmhead + 5 * MAP1.sync));
        show(bd.lat, g.mode !== 'empty');
        bd.lat.textContent = g.lat || '';
        if (!compact) bd.lat.setAttribute('x', (g.mode === 'mono' ? L + bd.monoRect.getAttribute('width') * 1 : x) + 8);
        // dashed lines: each part of the breakdown goes through the lead to its worker
        bd.curves.forEach((c) => {
          const vis = t >= c.a.from && t < c.a.to && g.mode === 'phases';
          show(c.path, vis);
          if (!vis) return;
          const sx = c.part === 'matvec' ? anchors['grp:matvec'][2] : c.part === 'sync' ? anchors.sync : anchors[c.part];
          const lx = X(c.a.at), ly = LEAD.line;
          c.path.setAttribute('d', `M${sx},${BD.y + BD.h} C${sx},${BD.y + BD.h + 26} ${lx},${ly - 30} ${lx},${ly}`);
        });
      }

      let c = cfg.events[0][1];
      for (const [et, str] of cfg.events) if (et <= t) c = str;
      setCaption(c, instant);
    }

    // ---- playback: event by event. Each step animates quickly to the moment where the event is
    // visible (its dwell point), then holds there long enough to read the caption.
    if (params.has('mkf-debug')) (window.__mkf = window.__mkf || {})[key] = { render, svg };
    const frozenKey = `mkf-${key}`;
    if (params.has(frozenKey)) {
      render(Number(params.get(frozenKey)), true);
      foot.querySelectorAll('.mkf-btn').forEach((b) => b.remove());
      return;
    }
    const stops = cfg.events.map((e) => e[2]).concat([100]);
    const readMs = (i) => {
      if (i >= cfg.events.length) return 3500; // the finished picture
      if (i === 0) return 2200; // the opening frame has little to look at, so move on soon
      const chars = cfg.events[i][1].replace(/<[^>]+>/g, '').length;
      return Math.min(4000, 1200 + chars * 13);
    };
    const moveMs = (a, b) => clamp(Math.abs(b - a) * 55, 600, 1500);
    let idx = reduced ? stops.length - 1 : (startIdx || 0);
    let t = reduced ? 100 : (startIdx ? stops[startIdx] : 0);
    let playing = !reduced, visible = false, alive = true, raf = 0;
    // The frame loop runs only while something moves or the figure is on screen and playing, so an
    // off-screen figure costs nothing. Background tabs need no check: browsers pause animation
    // frames there themselves (and some embedded views report a visible page as hidden).
    const wake = () => { if (!raf && alive) raf = requestAnimationFrame(tick); };
    let anim = null; // { from, to, start, dur }
    let holdUntil = 0;
    const setPlaying = (pl) => {
      playing = pl;
      playBtn.innerHTML = pl ? ICON.pause : ICON.play;
      playBtn.setAttribute('aria-label', pl ? 'Pause' : 'Play');
    };
    const ease = (u) => 1 - Math.pow(1 - u, 3);
    const goTo = (i, now, dur) => {
      const from = t;
      idx = i;
      anim = { from, to: stops[i], start: now, dur: dur == null ? moveMs(from, stops[i]) : dur };
    };
    setPlaying(playing);
    render(t, true);
    function tick(now) {
      raf = 0;
      if (!alive) return;
      if (!anim && bdBusy()) render(t); // keep the breakdown shrinking while the timeline holds
      if (anim) {
        const u = clamp((now - anim.start) / anim.dur);
        t = anim.from + (anim.to - anim.from) * ease(u);
        render(t);
        if (u >= 1) { anim = null; holdUntil = now + readMs(idx); }
      } else if (playing && visible && t !== stops[idx]) {
        goTo(idx, now); // reach the current event's moment first (start, or a restart from 0)
      } else if (playing && visible && now >= holdUntil) {
        if (idx >= stops.length - 1) { idx = 0; t = 0; render(0, true); holdUntil = now + 400; }
        else goTo(idx + 1, now);
      }
      if (anim || bdBusy() || (playing && visible)) wake();
    }
    wake();

    // back always lands exactly one event earlier; forward moves quickly to the next event
    foot.querySelector('[data-a="prev"]').addEventListener('click', () => {
      anim = null;
      idx = Math.max(0, idx - 1);
      t = stops[idx];
      render(t, true);
      holdUntil = performance.now() + readMs(idx);
      wake();
    });
    foot.querySelector('[data-a="next"]').addEventListener('click', () => {
      if (anim) { t = anim.to; anim = null; }
      const n = idx >= stops.length - 1 ? 0 : idx + 1;
      if (n === 0) { idx = 0; t = 0; render(0, true); holdUntil = performance.now() + 400; return; }
      goTo(n, performance.now(), 450);
      wake();
    });
    playBtn.addEventListener('click', () => {
      setPlaying(!playing);
      if (playing) holdUntil = performance.now() + 600;
      wake();
    });
    const onVis = () => { if (!document.hidden) { holdUntil = Math.max(holdUntil, performance.now() + 800); wake(); } };
    document.addEventListener('visibilitychange', onVis);
    // Safety net: if the loop is ever asleep while it should be playing, restart it.
    const watchdog = setInterval(() => { if (playing && visible) wake(); }, 1000);

    let io = null;
    if ('IntersectionObserver' in window) {
      let seen = false;
      io = new IntersectionObserver((es) => {
        visible = es[0].isIntersecting;
        // give the first event its reading time once the figure is actually on screen, and a short
        // pause before moving on when it comes back into view
        if (visible && !seen) { seen = true; holdUntil = performance.now() + readMs(idx); }
        else if (visible) holdUntil = Math.max(holdUntil, performance.now() + 800);
        if (visible) wake();
      }, { threshold: 0.3 });
      io.observe(root);
    } else {
      visible = true;
      holdUntil = performance.now() + readMs(idx);
    }
    return {
      compact,
      index: () => idx,
      refit: fitCaption,
      dispose() {
        alive = false;
        if (raf) cancelAnimationFrame(raf);
        if (io) io.disconnect();
        clearInterval(watchdog);
        document.removeEventListener('visibilitychange', onVis);
      },
    };
  }

  // Builds a figure and rebuilds it when the container crosses the compact width (a phone rotated,
  // a window resized), keeping its place in the story.
  function mount(root, cfg, key) {
    let inst = build(root, cfg, key, 0);
    if (!inst || !('ResizeObserver' in window)) return;
    let lastW = root.clientWidth;
    new ResizeObserver(() => {
      const w = root.clientWidth;
      if (w === lastW) return;
      lastW = w;
      const compact = w > 0 && w < COMPACT_BELOW;
      if (compact !== inst.compact) {
        const i = inst.index();
        inst.dispose();
        inst = build(root, cfg, key, i);
      } else inst.refit();
    }).observe(root);
  }

  function init() {
    document.querySelectorAll('.mkf[data-mkf]').forEach((root) => {
      if (root.dataset.mkfReady) return;
      root.dataset.mkfReady = '1';
      if (root.dataset.mkf === 'plugin') mount(root, PLUGIN, 'plugin');
      else if (root.dataset.mkf === 'dnc') mount(root, DNC, 'dnc');
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
