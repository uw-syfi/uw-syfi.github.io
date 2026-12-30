(() => {
const diagrams=document.querySelectorAll('.mlp svg');
const label=(x,y,t,cl='')=>'<text class="'+cl+'" x="'+x+'" y="'+(y+5)+'">'+t+'</text>';
const arrow=(d)=>'<path d="'+d+'"/>';
const marker='<defs><marker id="mlp-arrow" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><polygon points="0,0 6,3 0,6" fill="var(--line)"/></marker></defs>';
function box(x,y,w,t,tone='',h=36){
 return '<g class="'+tone+'"><rect x="'+(x-w/2)+'" y="'+(y-h/2)+'" width="'+w+'" height="'+h+'" rx="7"/>'+label(x,y,t)+'</g>';
}
const skip=d=>'<path class="skip" d="'+d+'"/>';
const comm=d=>'<path class="comm" d="'+d+'"/>';
const buffer=(x,y,name)=>'<g class="buffer">'+box(x,y,30,name,'',28)+'</g>';
const green='<defs><marker id="mlp-green" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><polygon points="0,0 6,3 0,6" fill="var(--k)"/></marker></defs>';
function draw(){
 const compact=diagrams[0].clientWidth<530;
 const w=compact?432:720, start=compact?48:80, bw=compact?63:99, pitch=compact?81:137;
 const end=start+2*pitch+bw, sum=compact?324:543,add=compact?402:665;
 function branch(y,tone=''){
  return box(start+bw/2,y,bw,'Linear',tone)+arrow('M'+(start+bw)+' '+y+'H'+(start+pitch-2))+box(start+pitch+bw/2,y,bw,'SiLU',tone)+arrow('M'+(start+pitch+bw)+' '+y+'H'+(start+2*pitch-2))+box(end-bw/2,y,bw,'Linear',tone);
 }
 function set(i,h,content){diagrams[i].setAttribute('viewBox','0 0 '+w+' '+h);diagrams[i].innerHTML=content}
 const input=compact?16:30;
 function residual(y){
  return skip('M'+input+' '+(y-15)+'V19H'+add+'V'+(y-20))+label(w/2,4,'Residual connection','label')+box(add,y,50,'Add','k');
 }
 set(0,108,marker+green+buffer(input,77,'X')+arrow('M'+(input+15)+' 77H'+(start-2))+branch(77)+arrow('M'+end+' 77H'+(add-27))+residual(77));
 const mid=130;
 let g=buffer(input,mid,'X')+residual(mid);
 for(const i of [0,1]){
  const y=85+90*i,tone=i?'b':'a',side=i?1:-1;
  g+='<g class="'+tone+'"><rect class="gpu" x="'+(start-16)+'" y="'+(y-47)+'" width="'+(end-start+24)+'" height="75" rx="9"/><text x="'+start+'" y="'+(y-26)+'" style="text-anchor:start;font-size:13px">GPU '+i+' partition</text></g>';
  g+=arrow('M'+input+' '+(mid+side*14)+'V'+y+'H'+(start-2))+branch(y,tone);
  g+=arrow('M'+end+' '+y+'H'+(end+10)+'L'+(sum-23)+' '+(mid+side*8));
 }
 set(1,210,g+box(sum,mid,43,'Sum','k')+arrow('M'+(sum+22)+' '+mid+'H'+(add-27)));
 if(compact){set(2,459,mobile());return}
 let run='';
 for(const i of [0,1]){
  const tone=i?'b':'a',d=i?-1:1,y=i?372:71,z=y+d*90;
  run+='<g class="'+tone+'"><rect class="gpu" x="2" y="'+(i?247:4)+'" width="716" height="192" rx="10"/>'+label(46,y-38*d,'GPU '+i)+'</g>';
  run+=label(49,y,'Compute','label')+label(75,z,'Communication','label');
  run+=skip('M114 '+(y-d*15)+' v'+(-d*27)+' H665 V'+(y-d*20))+label(392,y-d*53,'Keep X for the residual','label');
  run+=buffer(114,y,'X')+box(229,y,146,'Linear + SiLU',tone)+buffer(345,y,'S')+box(432,y,86,'Linear',tone)+buffer(520,y,'P')+box(665,y,62,'Add',tone);
  for(const [x,b] of [[129,154],[302,328],[360,387],[475,503]])run+=arrow('M'+x+' '+y+'H'+b);
  run+=arrow('M520 '+(y+d*14)+'V'+(z-d*20))+label(491,y+d*45,'wait','label');
  run+=box(520,z,118,'All-reduce','k')+arrow('M579 '+z+'H648')+buffer(665,z,'S');
  run+=arrow('M665 '+(z-d*14)+'V'+(y+d*20))+label(637,y+d*45,'wait','label');
  run+=label(344,y+d*33,'scratch','label')+label(565,y+d*3,'partial','label');
 }
 run+=comm('M511 180V261')+comm('M529 263V182')+label(420,221,'Exchange partials','k');
 set(2,446,run);
}
function mobile(){
 let g='';
 for(const i of [0,1]){
  const x=i?329:103,tone=i?'b':'a';
  g+='<g class="'+tone+'"><rect class="gpu" x="'+(x-101)+'" y="4" width="202" height="448" rx="9"/>'+label(x,23,'GPU '+i)+'</g>';
  g+=buffer(x,55,'X')+skip('M'+(x+16)+' 55H'+(x+83)+' V417H'+(x+39));
  g+=box(x,106,144,'Linear + SiLU',tone)+buffer(x,157,'S')+box(x,208,100,'Linear',tone)+buffer(x,259,'P')+box(x,315,123,'All-reduce','k')+buffer(x,369,'S')+box(x,417,74,'Add',tone);
  for(const [a,b] of [[69,86],[124,141],[171,188],[226,243],[273,295],[333,353],[383,397]])g+=arrow('M'+x+' '+a+'V'+b);
  g+=label(x-42,157,'scratch','label')+label(x-41,259,'partial','label')+label(x-29,283,'wait','label')+label(x-29,391,'wait','label');
 }
 return g+comm('M166 309H265')+comm('M266 321H167');
}
draw();window.addEventListener('resize',draw);
})();

(() => {
const H100_MODELS = [
  {
    id: "qwen-fp8",
    title: "Qwen 3.6 FP8",
    badge: "1.20-1.31\u00d7",
    sub: "1\u00d7 H100 \u00b7 coding sessions",
    footLeft: "Peak 1,546 vs 1,177 tok/s",
    footRight: "Accurate",
    coral: [
      { u:1,  user:764.6, gpu:484.1,  ttftMean:0.09, ttftMed:0.06, e2e:0.24 },
      { u:3,  user:349.3, gpu:733.6,  ttftMean:0.14, ttftMed:0.09, e2e:0.46 },
      { u:8,  user:187.1, gpu:1011.5, ttftMean:0.30, ttftMed:0.19, e2e:0.88 },
      { u:12, user:163.1, gpu:1126.1, ttftMean:0.52, ttftMed:0.44, e2e:1.19 },
      { u:24, user:112.1, gpu:1407.9, ttftMean:0.97, ttftMed:0.75, e2e:1.93 },
      { u:32, user:94.5,  gpu:1545.7, ttftMean:1.22, ttftMed:0.82, e2e:2.37 }
    ],
    vllm: [
      { u:1,  user:610.6, gpu:392.1,  ttftMean:0.11, ttftMed:0.08, e2e:0.29 },
      { u:3,  user:265.6, gpu:609.3,  ttftMean:0.14, ttftMed:0.10, e2e:0.55 },
      { u:8,  user:129.3, gpu:840.4,  ttftMean:0.22, ttftMed:0.15, e2e:1.08 },
      { u:12, user:92.4,  gpu:936.6,  ttftMean:0.25, ttftMed:0.19, e2e:1.43 },
      { u:24, user:53.3,  gpu:1111.6, ttftMean:0.41, ttftMed:0.27, e2e:2.49 },
      { u:32, user:43.8,  gpu:1177.0, ttftMean:0.58, ttftMed:0.36, e2e:3.09 }
    ]
  },
  {
    id: "ds-v4",
    title: "DeepSeek-V4-Flash",
    badge: "1.03-1.09\u00d7",
    sub: "4\u00d7 H100 \u00b7 coding sessions",
    footLeft: "Peak 212 vs 206 tok/s",
    footRight: "Accurate",
    coral: [
      { u:1,  user:529.4, gpu:76.5,  ttftMean:0.17, ttftMed:0.09, e2e:0.40 },
      { u:3,  user:222.8, gpu:119.0, ttftMean:0.22, ttftMed:0.13, e2e:0.76 },
      { u:8,  user:104.0, gpu:160.1, ttftMean:0.35, ttftMed:0.20, e2e:1.48 },
      { u:12, user:77.4,  gpu:181.2, ttftMean:0.47, ttftMed:0.26, e2e:2.02 },
      { u:24, user:45.9,  gpu:209.3, ttftMean:0.93, ttftMed:0.27, e2e:3.52 },
      { u:32, user:36.9,  gpu:212.4, ttftMean:1.31, ttftMed:0.28, e2e:4.59 }
    ],
    vllm: [
      { u:1,  user:533.5, gpu:71.9,  ttftMean:0.20, ttftMed:0.12, e2e:0.42 },
      { u:3,  user:227.9, gpu:115.1, ttftMean:0.26, ttftMed:0.17, e2e:0.79 },
      { u:8,  user:103.5, gpu:154.0, ttftMean:0.42, ttftMed:0.27, e2e:1.57 },
      { u:12, user:73.1,  gpu:168.6, ttftMean:0.53, ttftMed:0.33, e2e:2.17 },
      { u:24, user:42.1,  gpu:192.2, ttftMean:0.98, ttftMed:0.57, e2e:3.82 },
      { u:32, user:34.8,  gpu:205.5, ttftMean:1.35, ttftMed:0.78, e2e:4.86 }
    ]
  },
  {
    id: "ds-v2-lite",
    title: "DeepSeek-V2-Lite",
    badge: "0.98-1.19\u00d7",
    sub: "1\u00d7 H100 \u00b7 coding sessions",
    footLeft: "Peak 955 vs 941 tok/s",
    footRight: "Accurate",
    coral: [
      { u:1,  user:401.7, gpu:297.4, ttftMean:0.08, ttftMed:0.05, e2e:0.31 },
      { u:3,  user:180.0, gpu:457.1, ttftMean:0.10, ttftMed:0.06, e2e:0.59 },
      { u:8,  user:89.9,  gpu:645.3, ttftMean:0.13, ttftMed:0.08, e2e:1.09 },
      { u:12, user:66.5,  gpu:728.0, ttftMean:0.15, ttftMed:0.09, e2e:1.44 },
      { u:24, user:39.4,  gpu:849.0, ttftMean:0.32, ttftMed:0.23, e2e:2.45 },
      { u:32, user:32.8,  gpu:954.8, ttftMean:0.38, ttftMed:0.25, e2e:3.08 }
    ],
    vllm: [
      { u:1,  user:331.1, gpu:250.1, ttftMean:0.10, ttftMed:0.07, e2e:0.38 },
      { u:3,  user:161.4, gpu:405.9, ttftMean:0.12, ttftMed:0.09, e2e:0.67 },
      { u:8,  user:90.5,  gpu:639.1, ttftMean:0.15, ttftMed:0.11, e2e:1.15 },
      { u:12, user:69.0,  gpu:735.4, ttftMean:0.20, ttftMed:0.14, e2e:1.49 },
      { u:24, user:40.2,  gpu:868.9, ttftMean:0.32, ttftMed:0.22, e2e:2.48 },
      { u:32, user:32.5,  gpu:941.3, ttftMean:0.41, ttftMed:0.25, e2e:3.13 }
    ]
  }
];

const MI210_MODELS = [
  {
    id: "llama",
    title: "Llama 3.1 8B",
    badge: "1.55-1.64\u00d7",
    sub: "2\u00d7 MI210 \u00b7 coding sessions",
    footLeft: "Peak 84.9 vs 53.0 tok/s",
    footRight: "0 diff",
    coral: [
      { u:1,  user:222.6, gpu:51.6, ttftMean:0.44, ttftMed:0.22, e2e:0.81 },
      { u:3,  user:64.8,  gpu:68.4, ttftMean:0.55, ttftMed:0.33, e2e:1.83 },
      { u:8,  user:25.1,  gpu:79.8, ttftMean:0.91, ttftMed:0.49, e2e:4.23 },
      { u:12, user:17.5,  gpu:82.2, ttftMean:1.35, ttftMed:0.65, e2e:6.15 },
      { u:24, user:10.2,  gpu:84.9, ttftMean:3.54, ttftMed:1.53, e2e:11.66 },
      { u:32, user:8.5,   gpu:82.6, ttftMean:6.07, ttftMed:3.15, e2e:15.79 }
    ],
    vllm: [
      { u:1,  user:163.6, gpu:33.3, ttftMean:0.74, ttftMed:0.40, e2e:1.25 },
      { u:3,  user:39.0,  gpu:41.7, ttftMean:0.86, ttftMed:0.48, e2e:2.91 },
      { u:8,  user:15.3,  gpu:50.0, ttftMean:1.24, ttftMed:0.70, e2e:6.56 },
      { u:12, user:10.2,  gpu:50.9, ttftMean:1.68, ttftMed:0.91, e2e:9.65 },
      { u:24, user:5.5,   gpu:53.0, ttftMean:3.52, ttftMed:1.53, e2e:18.52 },
      { u:32, user:4.0,   gpu:51.7, ttftMean:4.56, ttftMed:1.52, e2e:24.96 }
    ]
  },
  {
    id: "gemma-text",
    title: "Gemma 3 27B Text",
    badge: "1.15-1.35\u00d7",
    sub: "2\u00d7 MI210 \u00b7 coding sessions",
    footLeft: "Peak 34.8 vs 29.6 tok/s",
    footRight: "0 diff",
    coral: [
      { u:1,  user:58.4, gpu:16.6, ttftMean:1.46,  ttftMed:0.64, e2e:3.34 },
      { u:3,  user:23.0, gpu:25.9, ttftMean:1.64,  ttftMed:0.72, e2e:6.41 },
      { u:8,  user:9.8,  gpu:32.1, ttftMean:2.59,  ttftMed:1.07, e2e:13.70 },
      { u:12, user:6.7,  gpu:33.0, ttftMean:3.61,  ttftMed:1.42, e2e:19.89 },
      { u:24, user:4.3,  gpu:34.8, ttftMean:12.85, ttftMed:3.79, e2e:38.21 },
      { u:32, user:3.9,  gpu:34.6, ttftMean:22.76, ttftMed:5.46, e2e:50.80 }
    ],
    vllm: [
      { u:1,  user:39.7, gpu:12.2, ttftMean:1.73,  ttftMed:0.81,  e2e:4.45 },
      { u:3,  user:19.0, gpu:21.2, ttftMean:2.04,  ttftMed:0.98,  e2e:7.77 },
      { u:8,  user:8.3,  gpu:27.2, ttftMean:2.98,  ttftMed:1.40,  e2e:16.13 },
      { u:12, user:5.8,  gpu:28.6, ttftMean:4.14,  ttftMed:1.83,  e2e:23.36 },
      { u:24, user:3.5,  gpu:29.6, ttftMean:12.55, ttftMed:6.92,  e2e:44.23 },
      { u:32, user:3.3,  gpu:29.2, ttftMean:26.75, ttftMed:19.67, e2e:59.55 }
    ]
  },
  {
    id: "gemma-img",
    title: "Gemma 3 27B Images",
    badge: "1.07-1.32\u00d7",
    sub: "2\u00d7 MI210 \u00b7 SQuAD 1.1 + images",
    footLeft: "Peak 198.6 vs 186.2 tok/s",
    footRight: "Accurate",
    coral: [
      { u:1,  user:48.6, gpu:22.5,  ttftMean:0.21, ttftMed:0.22, e2e:2.56 },
      { u:3,  user:40.5, gpu:56.3,  ttftMean:0.24, ttftMed:0.24, e2e:3.07 },
      { u:8,  user:29.8, gpu:110.7, ttftMean:0.27, ttftMed:0.24, e2e:4.10 },
      { u:12, user:25.0, gpu:140.3, ttftMean:0.27, ttftMed:0.24, e2e:4.86 },
      { u:24, user:16.3, gpu:181.0, ttftMean:0.32, ttftMed:0.25, e2e:7.33 },
      { u:32, user:13.6, gpu:198.6, ttftMean:0.34, ttftMed:0.26, e2e:8.74 }
    ],
    vllm: [
      { u:1,  user:36.4, gpu:17.1,  ttftMean:0.24, ttftMed:0.23, e2e:3.39 },
      { u:3,  user:30.7, gpu:42.9,  ttftMean:0.30, ttftMed:0.29, e2e:4.01 },
      { u:8,  user:24.9, gpu:93.1,  ttftMean:0.33, ttftMed:0.30, e2e:4.91 },
      { u:12, user:21.3, gpu:119.2, ttftMean:0.36, ttftMed:0.31, e2e:5.74 },
      { u:24, user:14.7, gpu:162.6, ttftMean:0.45, ttftMed:0.47, e2e:8.18 },
      { u:32, user:12.8, gpu:186.2, ttftMean:0.52, ttftMed:0.50, e2e:9.43 }
    ]
  }
];

const ALL_MODELS = [...H100_MODELS, ...MI210_MODELS];
const tooltip = document.getElementById("eval-tooltip");

function niceMax(v) {
  if (v <= 0) return 1;
  const pow = Math.pow(10, Math.floor(Math.log10(v)));
  const norm = v / pow;
  const step = norm <= 1.2 ? 1.2 : norm <= 1.6 ? 1.6 : norm <= 2 ? 2 : norm <= 2.4 ? 2.4 : norm <= 3.2 ? 3.2 : norm <= 4 ? 4 : norm <= 6 ? 6 : norm <= 8 ? 8 : 10;
  return step * pow;
}

function fmtNum(v) {
  if (v === 0) return "0";
  if (v >= 1000) return (v / 1000).toFixed(1).replace(/\.0$/, "") + "k";
  if (v >= 10) return Math.round(v).toString();
  if (v >= 1) return Number.isInteger(v) ? v.toString() : v.toFixed(1);
  return v.toFixed(2);
}

function renderParetoSVG(m) {
  const W = 216, H = 192;
  const pad = { l: 34, r: 16, t: 10, b: 28 };
  const pw = W - pad.l - pad.r;
  const ph = H - pad.t - pad.b;

  const allX = [...m.coral, ...m.vllm].map(d => d.user);
  const minX = Math.min(...allX) * 0.8;
  const maxX = Math.max(...allX) * 1.18;
  const lmin = Math.log10(minX), lmax = Math.log10(maxX);
  const xScale = v => pad.l + ((Math.log10(v) - lmin) / (lmax - lmin)) * pw;
  const cand = [2, 3, 5, 10, 20, 30, 50, 100, 200, 400, 800];
  let xTicks = cand.filter(t => t >= minX && t <= maxX);
  if (xTicks.length > 5) xTicks = xTicks.filter((_, i) => i % 2 === 0);
  const yMax = niceMax(Math.max(...m.coral.map(d => d.gpu), ...m.vllm.map(d => d.gpu)) * 1.1);
  const yScale = v => pad.t + ph - (v / yMax) * ph;
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map(f => f * yMax);

  let s = `<svg class="eval-chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">`;
  for (const yt of yTicks) {
    const y = yScale(yt);
    s += `<line class="eval-gridline" x1="${pad.l}" y1="${y.toFixed(1)}" x2="${W - pad.r}" y2="${y.toFixed(1)}" />`;
    s += `<text class="eval-tick" x="${pad.l - 5}" y="${(y + 3).toFixed(1)}" text-anchor="end">${fmtNum(yt)}</text>`;
  }
  for (const xt of xTicks) {
    const x = xScale(xt);
    s += `<line class="eval-gridline" x1="${x.toFixed(1)}" y1="${pad.t}" x2="${x.toFixed(1)}" y2="${H - pad.b}" />`;
    s += `<text class="eval-tick" x="${x.toFixed(1)}" y="${H - pad.b + 11}" text-anchor="middle">${xt}</text>`;
  }
  s += `<line class="eval-axis" x1="${pad.l}" y1="${pad.t}" x2="${pad.l}" y2="${H - pad.b}" />`;
  s += `<line class="eval-axis" x1="${pad.l}" y1="${H - pad.b}" x2="${W - pad.r}" y2="${H - pad.b}" />`;
  s += `<text class="eval-axislbl" x="${pad.l + pw / 2}" y="${H - 3}" text-anchor="middle">Per-user speed (tok/s, log) \u2192</text>`;
  s += `<text class="eval-axislbl" x="9" y="${pad.t + ph / 2}" text-anchor="middle" transform="rotate(-90 9 ${pad.t + ph / 2})">Output tok/s / GPU</text>`;

  const pathOf = arr => arr.map((d, i) => `${i === 0 ? "M" : "L"}${xScale(d.user).toFixed(1)},${yScale(d.gpu).toFixed(1)}`).join(" ");
  s += `<path class="eval-line-vllm" d="${pathOf(m.vllm)}" />`;
  s += `<path class="eval-line-coral" d="${pathOf(m.coral)}" />`;

  m.vllm.forEach((d, idx) => {
    const x = xScale(d.user).toFixed(1), y = yScale(d.gpu).toFixed(1);
    s += `<circle class="eval-dot-vllm" cx="${x}" cy="${y}" r="3.2" />`;
    s += `<circle class="eval-hit" cx="${x}" cy="${y}" r="12" data-eval-model="${m.id}" data-eval-idx="${idx}" />`;
  });
  m.coral.forEach((d, idx) => {
    const x = xScale(d.user), y = yScale(d.gpu);
    s += `<circle class="eval-dot-coral" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.6" />`;
    s += `<circle class="eval-hit" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="12" data-eval-model="${m.id}" data-eval-idx="${idx}" />`;
    if (d.u === 1 || d.u === 8 || d.u === 32) {
      const dx = d.u === 1 ? 5 : d.u === 32 ? 4 : 3;
      const dy = d.u === 1 ? -4 : -6.5;
      const anc = "start";
      s += `<text class="eval-ptlbl" x="${(x + dx).toFixed(1)}" y="${(y + dy).toFixed(1)}" text-anchor="${anc}">${d.u}u</text>`;
    }
  });
  s += `</svg>`;
  return s;
}

function renderEvalGrid(elId, models) {
  const el = document.getElementById(elId);
  if (!el) return;
  el.innerHTML = models.map(m => `
    <div class="eval-card">
      <div class="eval-card-head">
        <span class="eval-card-title">${m.title}</span>
        <span class="eval-badge">${m.badge}</span>
      </div>
      <div class="eval-card-sub">${m.sub}</div>
      <div class="eval-chart-wrap">${renderParetoSVG(m)}</div>
      <div class="eval-card-foot">
        <span><strong>${m.footLeft}</strong></span>
        <span>${m.footRight}</span>
      </div>
    </div>
  `).join("");

  const nav = document.querySelector(`[data-eval-nav="${elId}"]`);
  if (!nav || models.length <= 1) return;
  nav.innerHTML = `
    <button type="button" class="eval-nav-btn" data-dir="-1" aria-label="Previous plot">&#8249;</button>
    <span class="eval-nav-count">1 / ${models.length}</span>
    <button type="button" class="eval-nav-btn" data-dir="1" aria-label="Next plot">&#8250;</button>
  `;
  const prevBtn = nav.querySelector('[data-dir="-1"]');
  const nextBtn = nav.querySelector('[data-dir="1"]');
  const countEl = nav.querySelector('.eval-nav-count');
  let cur = 0;

  function syncNav(idx) {
    cur = Math.max(0, Math.min(models.length - 1, idx));
    countEl.textContent = `${cur + 1} / ${models.length}`;
    prevBtn.disabled = cur === 0;
    nextBtn.disabled = cur === models.length - 1;
  }

  function goTo(idx) {
    hideEvalTip();
    syncNav(idx);
    el.scrollTo({ left: cur * el.clientWidth, behavior: "smooth" });
  }

  prevBtn.addEventListener("click", () => goTo(cur - 1));
  nextBtn.addEventListener("click", () => goTo(cur + 1));

  let raf = 0;
  el.addEventListener("scroll", () => {
    hideEvalTip();
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      if (el.clientWidth > 0) {
        syncNav(Math.round(el.scrollLeft / el.clientWidth));
      }
    });
  }, { passive: true });

  syncNav(0);
}

let pinnedTipEl = null;

function hideEvalTip() {
  pinnedTipEl = null;
  tooltip.classList.remove("show");
}

function positionEvalTip(cx, cy, preferAbove) {
  const pad = 12;
  const w = tooltip.offsetWidth || 250;
  const h = tooltip.offsetHeight || 135;
  let x = preferAbove ? cx - w / 2 : cx + pad;
  let y = preferAbove ? cy - h - pad : cy + pad;
  if (x + w + 8 > window.innerWidth) x = preferAbove ? window.innerWidth - w - 8 : cx - w - pad;
  if (y + h + 8 > window.innerHeight) y = cy - h - pad;
  if (y < 8) y = cy + pad;
  tooltip.style.left = Math.max(8, x) + "px";
  tooltip.style.top = Math.max(8, y) + "px";
}

function showEvalTipFor(el, cx, cy, preferAbove) {
  const m = ALL_MODELS.find(x => x.id === el.dataset.evalModel);
  const idx = Number(el.dataset.evalIdx);
  const c = m.coral[idx], v = m.vllm[idx];
  const gpuRatio = (c.gpu / v.gpu).toFixed(2);
  const userRatio = (c.user / v.user).toFixed(2);
  tooltip.innerHTML = `
    <div class="eval-tt-head">${m.title} \u00b7 ${c.u} user${c.u > 1 ? "s" : ""}</div>
    <div class="eval-tt-row"><span>Throughput / GPU</span><span class="eval-tt-mono">${c.gpu} vs ${v.gpu} (${gpuRatio}\u00d7)</span></div>
    <div class="eval-tt-row"><span>Per-user speed</span><span class="eval-tt-mono">${c.user} vs ${v.user} (${userRatio}\u00d7)</span></div>
    <div class="eval-tt-row"><span>Median TTFT</span><span class="eval-tt-mono">${c.ttftMed}s vs ${v.ttftMed}s</span></div>
    <div class="eval-tt-row"><span>Mean TTFT</span><span class="eval-tt-mono">${c.ttftMean}s vs ${v.ttftMean}s</span></div>
    <div class="eval-tt-row"><span>Mean E2E</span><span class="eval-tt-mono">${c.e2e}s vs ${v.e2e}s</span></div>
  `;
  tooltip.classList.add("show");
  positionEvalTip(cx, cy, preferAbove);
}

renderEvalGrid("eval-grid-h100", H100_MODELS);
renderEvalGrid("eval-grid-mi210", MI210_MODELS);

document.querySelectorAll("circle[data-eval-model]").forEach(el => {
  el.addEventListener("mouseenter", e => {
    if (pinnedTipEl) return;
    showEvalTipFor(el, e.clientX, e.clientY, false);
  });
  el.addEventListener("mousemove", e => {
    if (pinnedTipEl) return;
    positionEvalTip(e.clientX, e.clientY, false);
  });
  el.addEventListener("mouseleave", () => {
    if (!pinnedTipEl) tooltip.classList.remove("show");
  });
  el.addEventListener("click", e => {
    e.stopPropagation();
    if (pinnedTipEl === el) {
      hideEvalTip();
      return;
    }
    pinnedTipEl = el;
    const r = el.getBoundingClientRect();
    showEvalTipFor(el, r.left + r.width / 2, r.top + r.height / 2, true);
  });
});

document.addEventListener("click", hideEvalTip);
})();
