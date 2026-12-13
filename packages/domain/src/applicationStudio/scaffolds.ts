import fs from 'node:fs';
import path from 'node:path';
import { writeAtomic } from '../wiki/paths.js';
import type { ApplicationClass, ApplicationTemplateId } from './types.js';

export type ScaffoldFile = { relativePath: string; contents: string };

export type ApplicationTemplate = {
  id: ApplicationTemplateId;
  title: string;
  description: string;
  applicationClass: ApplicationClass;
  defaultObjective: string;
  demoOrg?: 'emberforge' | 'meridian' | 'watershed' | 'generic';
};

export const APPLICATION_TEMPLATES: readonly ApplicationTemplate[] = [
  {
    id: 'interactive-dashboard',
    title: 'Interactive Dashboard',
    description: 'Tables, charts, filters, drill-down and CSV export.',
    applicationClass: 'interactive-dashboard',
    defaultObjective: 'Analyse a dataset with filters and selectable visualisations.',
    demoOrg: 'generic',
  },
  {
    id: 'analytical-tool',
    title: 'Analytical Tool',
    description: 'Scenario models with parameter controls and comparison.',
    applicationClass: 'analytical-tool',
    defaultObjective: 'Compare scenarios with editable assumptions.',
    demoOrg: 'generic',
  },
  {
    id: 'data-application',
    title: 'Data Application',
    description: 'Explore, filter and report on tabular data.',
    applicationClass: 'data-application',
    defaultObjective: 'Explore and transform a tabular dataset.',
    demoOrg: 'generic',
  },
  {
    id: 'internal-web-app',
    title: 'Internal Web Application',
    description: 'Forms and lightweight workflow UI.',
    applicationClass: 'internal-web-app',
    defaultObjective: 'Capture structured operational inputs.',
    demoOrg: 'generic',
  },
  {
    id: 'interactive-presentation',
    title: 'Interactive Presentation',
    description: 'Narrative report with embedded interactive charts.',
    applicationClass: 'interactive-presentation',
    defaultObjective: 'Present findings with explorable visualisations.',
    demoOrg: 'generic',
  },
  {
    id: 'financial-planner',
    title: 'Financial Scenario Planner',
    description: 'Editable assumptions with real calculated projections.',
    applicationClass: 'analytical-tool',
    defaultObjective: 'Plan cashflow under editable assumptions.',
    demoOrg: 'generic',
  },
  {
    id: 'emberforge-game-kpi',
    title: 'Emberforge Game KPI Dashboard',
    description: 'Retention, revenue and live-ops KPIs for game development.',
    applicationClass: 'interactive-dashboard',
    defaultObjective: 'Monitor game development and live-ops KPIs.',
    demoOrg: 'emberforge',
  },
  {
    id: 'meridian-production-planner',
    title: 'Meridian Production Planner',
    description: 'Production and delivery scenario planner.',
    applicationClass: 'analytical-tool',
    defaultObjective: 'Plan production capacity and delivery scenarios.',
    demoOrg: 'meridian',
  },
  {
    id: 'watershed-environment',
    title: 'Watershed Environmental Monitor',
    description: 'Environmental monitoring dashboard with site filters.',
    applicationClass: 'interactive-dashboard',
    defaultObjective: 'Monitor environmental indicators across sites.',
    demoOrg: 'watershed',
  },
];

export function applicationTemplateById(id: string): ApplicationTemplate | undefined {
  return APPLICATION_TEMPLATES.find((t) => t.id === id);
}

function shell(title: string, bodyHtml: string, scriptName: string, styleExtra = ''): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${title}</title>
  <link rel="stylesheet" href="styles.css" />
  <style>${styleExtra}</style>
</head>
<body>
  <header class="app-header">
    <h1>${title}</h1>
    <p class="subtitle">MCC Application Studio — live preview</p>
  </header>
  <main id="root">${bodyHtml}</main>
  <script src="${scriptName}"></script>
</body>
</html>
`;
}

const BASE_CSS = `*{box-sizing:border-box}body{margin:0;font-family:Segoe UI,system-ui,sans-serif;background:#0f1419;color:#e7ecf3}
.app-header{padding:1rem 1.25rem;border-bottom:1px solid #2a3441;background:#161c24}
.app-header h1{margin:0;font-size:1.25rem} .subtitle{margin:.25rem 0 0;color:#8b9bb0;font-size:.85rem}
main{padding:1rem 1.25rem;display:grid;gap:1rem}
.panel{background:#161c24;border:1px solid #2a3441;border-radius:8px;padding:1rem}
.panel h2{margin:0 0 .75rem;font-size:1rem}
.controls{display:flex;flex-wrap:wrap;gap:.75rem;align-items:end}
label{display:flex;flex-direction:column;gap:.25rem;font-size:.8rem;color:#8b9bb0}
input,select,button,textarea{font:inherit;padding:.4rem .55rem;border-radius:6px;border:1px solid #3a4656;background:#0f1419;color:#e7ecf3}
button{cursor:pointer;background:#2d6cdf;border-color:#2d6cdf}
button.secondary{background:#243044;border-color:#3a4656}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:.75rem}
.kpi{background:#0f1419;border:1px solid #2a3441;border-radius:8px;padding:.75rem}
.kpi .value{font-size:1.4rem;font-weight:600}.kpi .label{font-size:.75rem;color:#8b9bb0}
table{width:100%;border-collapse:collapse;font-size:.85rem}
th,td{text-align:left;padding:.4rem .5rem;border-bottom:1px solid #2a3441}
canvas{width:100%;max-height:280px;background:#0f1419;border-radius:6px}
.muted{color:#8b9bb0;font-size:.85rem}
.error{color:#f87171}
`;

function dashboardFiles(title: string, dataJson: string, metricKeys: string[]): ScaffoldFile[] {
  const keysLit = JSON.stringify(metricKeys);
  return [
    {
      relativePath: 'app/index.html',
      contents: shell(
        title,
        `<section class="panel controls" id="controls"></section>
<section class="panel"><div class="kpis" id="kpis"></div></section>
<section class="panel"><h2>Chart</h2><canvas id="chart" height="240"></canvas></section>
<section class="panel"><h2>Table</h2><div id="table"></div>
<p class="muted"><button type="button" id="exportBtn">Export filtered CSV</button></p></section>`,
        'app.js',
      ),
    },
    { relativePath: 'app/styles.css', contents: BASE_CSS },
    { relativePath: 'data/dataset.json', contents: dataJson },
    {
      relativePath: 'app/app.js',
      contents: `const METRIC_KEYS = ${keysLit};
let rows = [];
let filtered = [];

async function load() {
  const res = await fetch('../data/dataset.json');
  rows = await res.json();
  buildControls();
  apply();
}

function unique(key) {
  return [...new Set(rows.map((r) => String(r[key] ?? '')))].filter(Boolean).sort();
}

function buildControls() {
  const el = document.getElementById('controls');
  const dim = Object.keys(rows[0] || {}).find((k) => !METRIC_KEYS.includes(k)) || 'category';
  el.innerHTML = '';
  const catLabel = document.createElement('label');
  catLabel.textContent = dim;
  const sel = document.createElement('select');
  sel.id = 'filterDim';
  sel.innerHTML = '<option value="">All</option>' + unique(dim).map((v) => '<option>'+v+'</option>').join('');
  catLabel.appendChild(sel);
  const metricLabel = document.createElement('label');
  metricLabel.textContent = 'Metric';
  const metric = document.createElement('select');
  metric.id = 'metric';
  metric.innerHTML = METRIC_KEYS.map((k) => '<option value="'+k+'">'+k+'</option>').join('');
  metricLabel.appendChild(metric);
  const applyBtn = document.createElement('button');
  applyBtn.type = 'button';
  applyBtn.textContent = 'Apply filters';
  applyBtn.onclick = apply;
  el.append(catLabel, metricLabel, applyBtn);
  sel.onchange = apply;
  metric.onchange = apply;
  document.getElementById('exportBtn').onclick = exportCsv;
}

function apply() {
  const dim = Object.keys(rows[0] || {}).find((k) => !METRIC_KEYS.includes(k)) || 'category';
  const filter = document.getElementById('filterDim').value;
  const metric = document.getElementById('metric').value;
  filtered = rows.filter((r) => !filter || String(r[dim]) === filter);
  renderKpis(metric);
  renderChart(dim, metric);
  renderTable();
}

function sum(key) {
  return filtered.reduce((a, r) => a + Number(r[key] || 0), 0);
}

function renderKpis(metric) {
  const el = document.getElementById('kpis');
  el.innerHTML = METRIC_KEYS.map((k) => {
    const v = sum(k);
    const active = k === metric ? ' style="outline:1px solid #2d6cdf"' : '';
    return '<div class="kpi"'+active+'><div class="value">'+formatNum(v)+'</div><div class="label">'+k+'</div></div>';
  }).join('');
}

function formatNum(n) {
  if (Math.abs(n) >= 1000) return n.toLocaleString(undefined, { maximumFractionDigits: 1 });
  return String(Math.round(n * 100) / 100);
}

function renderChart(dim, metric) {
  const canvas = document.getElementById('chart');
  const ctx = canvas.getContext('2d');
  const w = canvas.width = canvas.clientWidth * devicePixelRatio;
  const h = canvas.height = 240 * devicePixelRatio;
  ctx.scale(devicePixelRatio, devicePixelRatio);
  const cw = w / devicePixelRatio, ch = h / devicePixelRatio;
  ctx.clearRect(0, 0, cw, ch);
  const groups = {};
  for (const r of filtered) {
    const k = String(r[dim] ?? '—');
    groups[k] = (groups[k] || 0) + Number(r[metric] || 0);
  }
  const labels = Object.keys(groups);
  const values = labels.map((l) => groups[l]);
  const max = Math.max(1, ...values);
  const barW = Math.max(12, (cw - 40) / Math.max(1, labels.length) - 8);
  labels.forEach((label, i) => {
    const x = 30 + i * (barW + 8);
    const bh = (values[i] / max) * (ch - 40);
    ctx.fillStyle = '#2d6cdf';
    ctx.fillRect(x, ch - 24 - bh, barW, bh);
    ctx.fillStyle = '#8b9bb0';
    ctx.font = '10px sans-serif';
    ctx.fillText(label.slice(0, 10), x, ch - 8);
  });
}

function renderTable() {
  if (!filtered.length) {
    document.getElementById('table').innerHTML = '<p class="muted">No rows</p>';
    return;
  }
  const cols = Object.keys(filtered[0]);
  let html = '<table><thead><tr>' + cols.map((c) => '<th>'+c+'</th>').join('') + '</tr></thead><tbody>';
  for (const r of filtered.slice(0, 200)) {
    html += '<tr>' + cols.map((c) => '<td>'+r[c]+'</td>').join('') + '</tr>';
  }
  html += '</tbody></table>';
  document.getElementById('table').innerHTML = html;
}

function exportCsv() {
  if (!filtered.length) return;
  const cols = Object.keys(filtered[0]);
  const lines = [cols.join(',')].concat(filtered.map((r) => cols.map((c) => JSON.stringify(r[c] ?? '')).join(',')));
  const blob = new Blob([lines.join('\\n')], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'export.csv';
  a.click();
}

load().catch((err) => {
  document.getElementById('root').innerHTML = '<p class="error">Failed to load data: '+err+'</p>';
});
`,
    },
    {
      relativePath: 'README.md',
      contents: `# ${title}\n\nInteractive dashboard scaffolded by MCC Application Studio.\n\nPreview serves \`app/\` on loopback only. Data is bound to \`data/dataset.json\` — not the full MCC filesystem.\n`,
    },
  ];
}

function financialPlannerFiles(): ScaffoldFile[] {
  return [
    {
      relativePath: 'app/index.html',
      contents: shell(
        'Financial Scenario Planner',
        `<section class="panel">
  <h2>Assumptions</h2>
  <div class="controls">
    <label>Starting cash ($) <input id="start" type="number" value="100000" /></label>
    <label>Monthly revenue ($) <input id="rev" type="number" value="25000" /></label>
    <label>Monthly costs ($) <input id="cost" type="number" value="18000" /></label>
    <label>Growth % / month <input id="growth" type="number" value="3" step="0.1" /></label>
    <label>Months <input id="months" type="number" value="12" min="1" max="60" /></label>
    <button type="button" id="calc">Recalculate</button>
  </div>
</section>
<section class="panel"><div class="kpis" id="kpis"></div></section>
<section class="panel"><h2>Projection</h2><canvas id="chart" height="240"></canvas><div id="table"></div></section>`,
        'app.js',
      ),
    },
    { relativePath: 'app/styles.css', contents: BASE_CSS },
    {
      relativePath: 'app/app.js',
      contents: `function project(start, rev, cost, growthPct, months) {
  const rows = [];
  let cash = start;
  let revenue = rev;
  for (let m = 1; m <= months; m++) {
    const costs = cost;
    const net = revenue - costs;
    cash += net;
    rows.push({ month: m, revenue: round(revenue), costs: round(costs), net: round(net), cash: round(cash) });
    revenue *= 1 + growthPct / 100;
  }
  return rows;
}
function round(n) { return Math.round(n * 100) / 100; }

function run() {
  const start = Number(document.getElementById('start').value);
  const rev = Number(document.getElementById('rev').value);
  const cost = Number(document.getElementById('cost').value);
  const growth = Number(document.getElementById('growth').value);
  const months = Number(document.getElementById('months').value);
  const rows = project(start, rev, cost, growth, months);
  const end = rows[rows.length - 1];
  document.getElementById('kpis').innerHTML = [
    ['Ending cash', end.cash],
    ['Final month net', end.net],
    ['Final revenue', end.revenue],
  ].map(([l,v]) => '<div class="kpi"><div class="value">'+v.toLocaleString()+'</div><div class="label">'+l+'</div></div>').join('');
  const canvas = document.getElementById('chart');
  const ctx = canvas.getContext('2d');
  const w = canvas.width = canvas.clientWidth * devicePixelRatio;
  const h = canvas.height = 240 * devicePixelRatio;
  ctx.scale(devicePixelRatio, devicePixelRatio);
  const cw = w / devicePixelRatio, ch = h / devicePixelRatio;
  ctx.clearRect(0,0,cw,ch);
  const max = Math.max(...rows.map((r) => r.cash), 1);
  ctx.beginPath();
  rows.forEach((r, i) => {
    const x = 20 + (i / (rows.length - 1 || 1)) * (cw - 40);
    const y = ch - 20 - (r.cash / max) * (ch - 40);
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = '#34d399';
  ctx.lineWidth = 2;
  ctx.stroke();
  let html = '<table><thead><tr><th>Month</th><th>Revenue</th><th>Costs</th><th>Net</th><th>Cash</th></tr></thead><tbody>';
  for (const r of rows) html += '<tr><td>'+r.month+'</td><td>'+r.revenue+'</td><td>'+r.costs+'</td><td>'+r.net+'</td><td>'+r.cash+'</td></tr>';
  html += '</tbody></table>';
  document.getElementById('table').innerHTML = html;
  window.__mccProjection = rows;
}
document.getElementById('calc').onclick = run;
run();
`,
    },
    {
      relativePath: 'README.md',
      contents:
        '# Financial Scenario Planner\n\nEditable assumptions drive deterministic cash projections. Recalculate after changing inputs.\n',
    },
  ];
}

function dataAppFiles(): ScaffoldFile[] {
  const data = JSON.stringify(
    [
      { id: 1, region: 'North', product: 'Alpha', units: 120, revenue: 24000 },
      { id: 2, region: 'North', product: 'Beta', units: 80, revenue: 16000 },
      { id: 3, region: 'South', product: 'Alpha', units: 95, revenue: 19000 },
      { id: 4, region: 'South', product: 'Beta', units: 110, revenue: 22000 },
      { id: 5, region: 'West', product: 'Alpha', units: 70, revenue: 14000 },
      { id: 6, region: 'West', product: 'Gamma', units: 55, revenue: 16500 },
    ],
    null,
    2,
  );
  return [
    {
      relativePath: 'app/index.html',
      contents: shell(
        'Data Explorer',
        `<section class="panel controls">
  <label>Search <input id="q" placeholder="region or product" /></label>
  <label>Min revenue <input id="minRev" type="number" value="0" /></label>
  <button type="button" id="go">Filter</button>
</section>
<section class="panel"><h2>Results</h2><div id="out"></div><p class="muted" id="summary"></p></section>`,
        'app.js',
      ),
    },
    { relativePath: 'app/styles.css', contents: BASE_CSS },
    { relativePath: 'data/dataset.json', contents: data },
    {
      relativePath: 'app/app.js',
      contents: `let rows=[];
async function load(){rows=await(await fetch('../data/dataset.json')).json();run()}
function run(){
  const q=(document.getElementById('q').value||'').toLowerCase();
  const min=Number(document.getElementById('minRev').value)||0;
  const out=rows.filter(r=>Number(r.revenue)>=min && (!q || String(r.region).toLowerCase().includes(q)||String(r.product).toLowerCase().includes(q)));
  const cols=Object.keys(out[0]||rows[0]||{});
  let html='<table><thead><tr>'+cols.map(c=>'<th>'+c+'</th>').join('')+'</tr></thead><tbody>';
  for(const r of out) html+='<tr>'+cols.map(c=>'<td>'+r[c]+'</td>').join('')+'</tr>';
  html+='</tbody></table>';
  document.getElementById('out').innerHTML=html||'<p class="muted">No rows</p>';
  const total=out.reduce((a,r)=>a+Number(r.revenue||0),0);
  document.getElementById('summary').textContent=out.length+' rows · revenue sum '+total.toLocaleString();
}
document.getElementById('go').onclick=run;
document.getElementById('q').oninput=run;
load();
`,
    },
    { relativePath: 'README.md', contents: '# Data Application\n\nFilter and summarise bundled tabular data.\n' },
  ];
}

function internalWebFiles(): ScaffoldFile[] {
  return [
    {
      relativePath: 'app/index.html',
      contents: shell(
        'Internal Request Form',
        `<section class="panel">
  <h2>New request</h2>
  <div class="controls">
    <label>Title <input id="title" /></label>
    <label>Priority
      <select id="priority"><option>low</option><option>medium</option><option>high</option></select>
    </label>
    <label>Notes <textarea id="notes" rows="3"></textarea></label>
    <button type="button" id="add">Add to queue</button>
  </div>
</section>
<section class="panel"><h2>Queue</h2><div id="queue"></div></section>`,
        'app.js',
      ),
    },
    { relativePath: 'app/styles.css', contents: BASE_CSS },
    {
      relativePath: 'app/app.js',
      contents: `const KEY='mcc-app-queue';
function load(){try{return JSON.parse(localStorage.getItem(KEY)||'[]')}catch{return[]}}
function save(items){localStorage.setItem(KEY,JSON.stringify(items));render()}
function render(){
  const items=load();
  if(!items.length){document.getElementById('queue').innerHTML='<p class="muted">Empty</p>';return}
  document.getElementById('queue').innerHTML='<table><thead><tr><th>Title</th><th>Priority</th><th>Notes</th><th></th></tr></thead><tbody>'+
    items.map((it,i)=>'<tr><td>'+it.title+'</td><td>'+it.priority+'</td><td>'+it.notes+'</td><td><button class="secondary" data-i="'+i+'">Done</button></td></tr>').join('')+
    '</tbody></table>';
  document.querySelectorAll('[data-i]').forEach(btn=>btn.onclick=()=>{const next=load();next.splice(Number(btn.dataset.i),1);save(next)});
}
document.getElementById('add').onclick=()=>{
  const title=document.getElementById('title').value.trim();
  if(!title)return;
  const items=load();
  items.push({title,priority:document.getElementById('priority').value,notes:document.getElementById('notes').value.trim()});
  document.getElementById('title').value='';
  document.getElementById('notes').value='';
  save(items);
};
render();
`,
    },
    { relativePath: 'README.md', contents: '# Internal Web App\n\nLocal queue form (browser storage only).\n' },
  ];
}

function presentationFiles(): ScaffoldFile[] {
  const data = JSON.stringify(
    [
      { slide: 1, label: 'Q1', score: 62 },
      { slide: 1, label: 'Q2', score: 71 },
      { slide: 1, label: 'Q3', score: 68 },
      { slide: 1, label: 'Q4', score: 79 },
    ],
    null,
    2,
  );
  return [
    {
      relativePath: 'app/index.html',
      contents: shell(
        'Interactive Research Report',
        `<section class="panel">
  <h2 id="slideTitle">1 · Context</h2>
  <p id="narrative" class="muted"></p>
  <div class="controls">
    <button type="button" class="secondary" id="prev">Previous</button>
    <button type="button" id="next">Next</button>
  </div>
</section>
<section class="panel"><canvas id="chart" height="220"></canvas></section>`,
        'app.js',
      ),
    },
    { relativePath: 'app/styles.css', contents: BASE_CSS },
    { relativePath: 'data/dataset.json', contents: data },
    {
      relativePath: 'app/app.js',
      contents: `const slides=[
  {title:'1 · Context',text:'This report summarises quarterly performance with interactive charts.'},
  {title:'2 · Trend',text:'Scores improved through the year; use the chart to inspect values.'},
  {title:'3 · Next steps',text:'Prioritise the weakest quarter for follow-up work.'},
];
let idx=0, rows=[];
async function load(){rows=await(await fetch('../data/dataset.json')).json();show()}
function show(){
  const s=slides[idx];
  document.getElementById('slideTitle').textContent=s.title;
  document.getElementById('narrative').textContent=s.text;
  const canvas=document.getElementById('chart');
  const ctx=canvas.getContext('2d');
  const w=canvas.width=canvas.clientWidth*devicePixelRatio;
  const h=canvas.height=220*devicePixelRatio;
  ctx.scale(devicePixelRatio,devicePixelRatio);
  const cw=w/devicePixelRatio,ch=h/devicePixelRatio;
  ctx.clearRect(0,0,cw,ch);
  const max=Math.max(...rows.map(r=>r.score),1);
  const barW=(cw-40)/rows.length-8;
  rows.forEach((r,i)=>{
    const bh=(r.score/max)*(ch-40);
    const x=20+i*(barW+8);
    ctx.fillStyle='#a78bfa';
    ctx.fillRect(x,ch-24-bh,barW,bh);
    ctx.fillStyle='#8b9bb0';
    ctx.font='11px sans-serif';
    ctx.fillText(r.label,x,ch-8);
  });
}
document.getElementById('prev').onclick=()=>{idx=Math.max(0,idx-1);show()};
document.getElementById('next').onclick=()=>{idx=Math.min(slides.length-1,idx+1);show()};
load();
`,
    },
    { relativePath: 'README.md', contents: '# Interactive Presentation\n\nNarrative slides with a live chart.\n' },
  ];
}

function meridianPlannerFiles(): ScaffoldFile[] {
  return [
    {
      relativePath: 'app/index.html',
      contents: shell(
        'Meridian Production & Delivery Planner',
        `<section class="panel">
  <h2>Scenario inputs</h2>
  <div class="controls">
    <label>Weekly capacity (units) <input id="cap" type="number" value="400" /></label>
    <label>Demand (units) <input id="demand" type="number" value="520" /></label>
    <label>Overtime factor <input id="ot" type="number" value="1.25" step="0.05" /></label>
    <label>Unit margin ($) <input id="margin" type="number" value="85" /></label>
    <button type="button" id="run">Compare scenarios</button>
  </div>
</section>
<section class="panel"><div class="kpis" id="kpis"></div></section>
<section class="panel"><h2>Scenarios</h2><div id="table"></div></section>`,
        'app.js',
      ),
    },
    { relativePath: 'app/styles.css', contents: BASE_CSS },
    {
      relativePath: 'app/app.js',
      contents: `function scenarios(cap, demand, ot, margin) {
  const baseShip = Math.min(cap, demand);
  const otShip = Math.min(Math.floor(cap * ot), demand);
  const backlogBase = Math.max(0, demand - baseShip);
  const backlogOt = Math.max(0, demand - otShip);
  return [
    { name: 'Base capacity', shipped: baseShip, backlog: backlogBase, contribution: baseShip * margin },
    { name: 'With overtime', shipped: otShip, backlog: backlogOt, contribution: otShip * margin },
    { name: 'Demand met only if capacity ≥ demand', shipped: demand <= cap ? demand : 0, backlog: demand <= cap ? 0 : demand, contribution: (demand <= cap ? demand : 0) * margin },
  ];
}
function run() {
  const cap = Number(document.getElementById('cap').value);
  const demand = Number(document.getElementById('demand').value);
  const ot = Number(document.getElementById('ot').value);
  const margin = Number(document.getElementById('margin').value);
  const rows = scenarios(cap, demand, ot, margin);
  const best = rows.reduce((a, b) => (b.contribution > a.contribution ? b : a));
  document.getElementById('kpis').innerHTML =
    '<div class="kpi"><div class="value">'+best.name+'</div><div class="label">Best contribution</div></div>'+
    '<div class="kpi"><div class="value">'+best.contribution.toLocaleString()+'</div><div class="label">Contribution $</div></div>';
  document.getElementById('table').innerHTML = '<table><thead><tr><th>Scenario</th><th>Shipped</th><th>Backlog</th><th>Contribution</th></tr></thead><tbody>'+
    rows.map(r=>'<tr><td>'+r.name+'</td><td>'+r.shipped+'</td><td>'+r.backlog+'</td><td>'+r.contribution.toLocaleString()+'</td></tr>').join('')+
    '</tbody></table>';
  window.__mccScenarios = rows;
}
document.getElementById('run').onclick = run;
run();
`,
    },
    {
      relativePath: 'README.md',
      contents: '# Meridian Production Planner\n\nCompares base vs overtime capacity against demand with contribution margin.\n',
    },
  ];
}

export function buildScaffoldFiles(templateId: ApplicationTemplateId | string, title: string): ScaffoldFile[] {
  switch (templateId) {
    case 'financial-planner':
      return financialPlannerFiles();
    case 'data-application':
      return dataAppFiles();
    case 'internal-web-app':
      return internalWebFiles();
    case 'interactive-presentation':
      return presentationFiles();
    case 'analytical-tool':
      return financialPlannerFiles();
    case 'meridian-production-planner':
      return meridianPlannerFiles();
    case 'emberforge-game-kpi':
      return dashboardFiles(
        title || 'Emberforge Game KPI Dashboard',
        JSON.stringify(
          [
            { week: 'W1', mode: 'PvE', dau: 4200, revenue: 18000, retention_d7: 0.32 },
            { week: 'W1', mode: 'PvP', dau: 3100, revenue: 22000, retention_d7: 0.28 },
            { week: 'W2', mode: 'PvE', dau: 4500, revenue: 19500, retention_d7: 0.34 },
            { week: 'W2', mode: 'PvP', dau: 3300, revenue: 24100, retention_d7: 0.29 },
            { week: 'W3', mode: 'PvE', dau: 4800, revenue: 21000, retention_d7: 0.35 },
            { week: 'W3', mode: 'PvP', dau: 3600, revenue: 26000, retention_d7: 0.31 },
          ],
          null,
          2,
        ),
        ['dau', 'revenue', 'retention_d7'],
      );
    case 'watershed-environment':
      return dashboardFiles(
        title || 'Watershed Environmental Monitor',
        JSON.stringify(
          [
            { site: 'River Bend', indicator: 'turbidity', value: 12.4, unit: 'NTU' },
            { site: 'River Bend', indicator: 'dissolved_oxygen', value: 8.1, unit: 'mg/L' },
            { site: 'Marsh Gate', indicator: 'turbidity', value: 18.2, unit: 'NTU' },
            { site: 'Marsh Gate', indicator: 'dissolved_oxygen', value: 6.4, unit: 'mg/L' },
            { site: 'Upland Well', indicator: 'turbidity', value: 4.1, unit: 'NTU' },
            { site: 'Upland Well', indicator: 'dissolved_oxygen', value: 9.0, unit: 'mg/L' },
          ],
          null,
          2,
        ),
        ['value'],
      );
    case 'interactive-dashboard':
    default:
      return dashboardFiles(
        title || 'Interactive Dashboard',
        JSON.stringify(
          [
            { category: 'North', sales: 120, margin: 28, nps: 42 },
            { category: 'South', sales: 95, margin: 31, nps: 38 },
            { category: 'East', sales: 140, margin: 25, nps: 45 },
            { category: 'West', sales: 110, margin: 33, nps: 40 },
          ],
          null,
          2,
        ),
        ['sales', 'margin', 'nps'],
      );
  }
}

export function writeScaffoldToDisk(sourceRoot: string, files: ScaffoldFile[]): void {
  for (const file of files) {
    const absolute = path.join(sourceRoot, file.relativePath);
    fs.mkdirSync(path.dirname(absolute), { recursive: true });
    writeAtomic(absolute, Buffer.from(file.contents, 'utf8'));
  }
}

/** Deterministic financial projection used by tests (mirrors scaffold math). */
export function projectFinancialScenario(input: {
  start: number;
  monthlyRevenue: number;
  monthlyCosts: number;
  growthPct: number;
  months: number;
}): Array<{ month: number; revenue: number; costs: number; net: number; cash: number }> {
  const rows: Array<{ month: number; revenue: number; costs: number; net: number; cash: number }> = [];
  let cash = input.start;
  let revenue = input.monthlyRevenue;
  for (let m = 1; m <= input.months; m++) {
    const costs = input.monthlyCosts;
    const net = revenue - costs;
    cash += net;
    rows.push({
      month: m,
      revenue: Math.round(revenue * 100) / 100,
      costs: Math.round(costs * 100) / 100,
      net: Math.round(net * 100) / 100,
      cash: Math.round(cash * 100) / 100,
    });
    revenue *= 1 + input.growthPct / 100;
  }
  return rows;
}
