// Dissent web pages — one shared design for the local server and Vercel.
//
// KineTex dark dashboard theme, mobile-first: every page fits a 390px
// phone with no sideways scroll. No external assets, no dependencies —
// the CSS is inline so the pages work identically on localhost and on
// Vercel. All user-visible text is en-GB.

import { dataConfidence } from "../agent/dissent.js";

export function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const usd = (n) =>
  n === null || n === undefined || Number.isNaN(Number(n))
    ? "unknown"
    : `$${Math.round(Number(n)).toLocaleString("en-US")}`;

const changeWord = (n) => {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "unknown";
  const v = Number(n);
  if (v > 0) return `up ${v}%`;
  if (v < 0) return `down ${Math.abs(v)}%`;
  return "0%";
};

// Price with enough precision for tiny token prices: "$0.00000216".
const fmtPrice = (n) => {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "unknown";
  const v = Number(n);
  if (v >= 1000) return `$${Math.round(v).toLocaleString("en-US")}`;
  if (v >= 1) return `$${v.toFixed(2)}`;
  return `$${Number(v.toPrecision(3))}`;
};

// Inline SVG line chart of the 30 day closes. No JS, no external request.
function historyChart(f) {
  const pts = (f.history30d || []).filter((n) => Number.isFinite(Number(n))).map(Number);
  if (pts.length < 2) return "";
  const W = 600, H = 180, P = 8;
  const min = Math.min(...pts), max = Math.max(...pts);
  const span = max - min || 1;
  const xy = pts.map((v, i) => {
    const x = P + (i * (W - 2 * P)) / (pts.length - 1);
    const y = P + (1 - (v - min) / span) * (H - 2 * P);
    return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
  });
  const line = xy.map(([x, y]) => `${x},${y}`).join(" ");
  const area = `${P},${H - P} ${line} ${W - P},${H - P}`;
  const first = pts[0], last = pts[pts.length - 1];
  const change = f.change30dPct;
  const changeText =
    change === null || change === undefined ? "" : ` · 30 day change ${changeWord(change)}`;
  // The line follows the direction: bright green for a rise, red for
  // a fall. The caption dates the range, so the chart is not just a
  // shape. The range pills re-render from the same closes, so 1W shows
  // the last 7 days and 1M shows all 30; nothing is invented.
  const up = last >= first;
  const stroke = up ? "#2EE66B" : "#F0524D";
  const fill = up ? "rgba(46,230,107,0.08)" : "rgba(240,82,77,0.08)";
  const end = new Date();
  const start = new Date(end.getTime() - (pts.length - 1) * 24 * 60 * 60 * 1000);
  const fmtDay = (d) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  const closesJson = JSON.stringify(pts);
  return `<div class="chart" data-chart data-closes='${closesJson}'><div class="chart-head"><h3>Price, last 30 days</h3><div class="range-pills" role="group" aria-label="Chart range"><button type="button" data-range="7">1W</button><button type="button" data-range="30" class="active" aria-pressed="true">1M</button></div></div><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Price chart, last 30 days"><polygon points="${area}" fill="${fill}"/><polyline points="${line}" fill="none" stroke="${stroke}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg><p class="cap">From ${fmtPrice(first)} on ${fmtDay(start)} to ${fmtPrice(last)} on ${fmtDay(end)}${changeText}</p></div><script>(function(){var c=document.querySelector('[data-chart]');if(!c)return;var all=JSON.parse(c.getAttribute('data-closes'));var svg=c.querySelector('svg');var line=svg.querySelector('polyline');var area=svg.querySelector('polygon');var cap=c.querySelector('.cap');var pills=c.querySelectorAll('[data-range]');function fmtP(n){if(n>=1000)return '$'+Math.round(n).toLocaleString('en-US');if(n>=1)return '$'+n.toFixed(2);return '$'+Number(n.toPrecision(3));}function fmtD(d){return d.toLocaleDateString('en-GB',{day:'numeric',month:'short'});}function render(n){var p=all.slice(-n);var W=600,H=180,P=8;var min=Math.min.apply(null,p),max=Math.max.apply(null,p);var span=max-min||1;var xy=p.map(function(v,i){var x=P+(i*(W-2*P))/(p.length-1);var y=P+(1-(v-min)/span)*(H-2*P);return [Math.round(x*10)/10,Math.round(y*10)/10];});var l=xy.map(function(q){return q[0]+','+q[1];}).join(' ');line.setAttribute('points',l);area.setAttribute('points',P+','+(H-P)+' '+l+' '+(W-P)+','+(H-P));var up=p[p.length-1]>=p[0];line.setAttribute('stroke',up?'#2EE66B':'#F0524D');area.setAttribute('fill',up?'rgba(46,230,107,0.08)':'rgba(240,82,77,0.08)');var end=new Date();var start=new Date(end.getTime()-(p.length-1)*24*60*60*1000);var ch=Math.round(((p[p.length-1]-p[0])/p[0])*10000)/100;var chT=' · '+(n===7?'7 day change ':'30 day change ')+(ch>0?'up '+ch+'%':ch<0?'down '+Math.abs(ch)+'%':'0%');cap.textContent='From '+fmtP(p[0])+' on '+fmtD(start)+' to '+fmtP(p[p.length-1])+' on '+fmtD(end)+chT;}pills.forEach(function(b){b.addEventListener('click',function(){pills.forEach(function(x){x.classList.remove('active');x.removeAttribute('aria-pressed');});b.classList.add('active');b.setAttribute('aria-pressed','true');render(Number(b.getAttribute('data-range')));});});})();</script>`;
}

// Small sparkline from a closes series, same direction colours as the
// big chart. No axes, no labels: it only shows the shape of the move.
function sparkline(closes) {
  const pts = (closes || []).filter((n) => Number.isFinite(Number(n))).map(Number);
  if (pts.length < 2) return "";
  const W = 220, H = 48, P = 2;
  const min = Math.min(...pts), max = Math.max(...pts);
  const span = max - min || 1;
  const line = pts
    .map((v, i) => {
      const x = P + (i * (W - 2 * P)) / (pts.length - 1);
      const y = P + (1 - (v - min) / span) * (H - 2 * P);
      return `${Math.round(x * 10) / 10},${Math.round(y * 10) / 10}`;
    })
    .join(" ");
  const stroke = pts[pts.length - 1] >= pts[0] ? "#2EE66B" : "#F0524D";
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" role="img" aria-label="Price shape, last 30 days"><polyline points="${line}" fill="none" stroke="${stroke}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}

// Market cards for the watched tokens: name, price, the real 24 hour
// change from the deepest pool, and the bear strength. A figure that
// could not be sourced reads unknown, never a guess.
function marketCards(entries) {
  const list = (entries || []).filter((e) => e?.figures || e?.bearStrength).slice(0, 3);
  if (!list.length) return "";
  const cards = list
    .map((e) => {
      const f = e.figures || {};
      const sym = shownSymbol(e.name, e.symbol);
      const initial = String(e.symbol || e.name || "?").charAt(0).toUpperCase();
      const chg = f.priceChange24hPct;
      const chgHtml =
        chg == null || Number.isNaN(Number(chg))
          ? `<p class="mkt-change muted">24h change unknown</p>`
          : `<p class="mkt-change ${Number(chg) >= 0 ? "up" : "down"}">${Number(chg) >= 0 ? "▲" : "▼"} ${Math.abs(Math.round(Number(chg) * 10) / 10)}%</p>`;
      const bs = e.bearStrength?.score ?? (e.history?.length ? e.history[e.history.length - 1].bearStrength : null);
      return `<a class="mkt" href="/investigate?mint=${esc(e.mint)}"><div class="mkt-top"><span class="mkt-coin">${esc(initial)}</span><p class="mkt-name">${esc(e.name ?? e.symbol ?? e.mint)}${sym ? ` (${esc(sym)})` : ""}</p></div><p class="mkt-price">${esc(fmtPrice(f.priceUsd))}</p>${chgHtml}<p class="mkt-bear">Bear strength ${bs != null ? `${esc(String(bs))} / 100` : "unknown"}</p></a>`;
    })
    .join("");
  return `<h2 class="section">Watched tokens</h2><p class="section-sub">Live figures from the latest verdicts.</p><div class="market-row">${cards}</div>`;
}

// The symbol as shown next to a name: uppercased, and dropped entirely
// when it just repeats the name (CoinGecko returns "Bonk" as the symbol
// for BONK, which used to render as "Bonk (Bonk)").
function shownSymbol(name, symbol) {
  if (!symbol) return null;
  const s = String(symbol).toUpperCase();
  if (name && s === String(name).toUpperCase()) return null;
  return s;
}

// Human time, no hyphens: "1 Dec 2026, 21:46 UTC".
const fmtTime = (iso) => {
  try {
    return (
      new Date(iso).toLocaleString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
        timeZone: "UTC",
      }) + " UTC"
    );
  } catch {
    return String(iso ?? "");
  }
};

export const CSS = `
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:#070D08;background-image:radial-gradient(900px 420px at 85% -120px,rgba(46,230,107,.16),rgba(46,230,107,0) 70%),radial-gradient(700px 320px at 8% -80px,rgba(46,230,107,.08),rgba(46,230,107,0) 70%),linear-gradient(180deg,#0A120B,#070D08 320px);color:#F2F6F2;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:17px;line-height:1.6}
a{color:#2EE66B}
.wrap{max-width:1080px;margin:0 auto;padding:0 20px 72px}
.mono{font-family:ui-monospace,'SF Mono',Menlo,Consolas,monospace}
.break{overflow-wrap:anywhere;word-break:break-word}
.kicker{margin:28px 0 6px;font-size:12px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:#2EE66B}
.wordmark{font-size:44px;line-height:1.05;font-weight:800;margin:0 0 8px;letter-spacing:-.02em}
.wordmark .dot{color:#2EE66B}
.hero{font-size:28px;line-height:1.25;font-weight:800;margin:18px 0 12px;letter-spacing:-.01em}
.lede{font-size:18px;color:#B9C8BB;margin:0 0 24px}
.card{background:#101A11;border:1px solid rgba(255,255,255,.09);border-radius:20px;padding:20px;margin:0 0 20px}
.card h2{font-size:22px;margin:0 0 10px}
.card p{margin:0 0 12px}
.card p:last-child{margin-bottom:0}
.card h2.section{margin-top:0}
label{display:block;font-size:14px;font-weight:600;margin:0 0 6px;color:#D8E2D9}
input[type=text],input[type=number]{width:100%;padding:14px;font-size:16px;border:1px solid rgba(255,255,255,.14);border-radius:12px;background:#0C130D;color:#F2F6F2}
input[type=text]:focus,input[type=number]:focus{outline:2px solid #2EE66B;outline-offset:1px;border-color:#2EE66B}
button,.btn{display:block;width:100%;padding:14px 18px;font-size:17px;font-weight:700;text-align:center;color:#052012;background:#2EE66B;border:0;border-radius:12px;cursor:pointer;text-decoration:none}
button:disabled{opacity:.6;cursor:wait}
button:hover:not(:disabled),.btn:hover{background:#3DF07D}
.btn-red{background:#F0524D;color:#fff}
.btn-red:hover{background:#D94440}
.status{margin:12px 0 0;font-size:15px;color:#9AAB9C}
.try{margin:14px 0 0;font-size:15px;text-align:center}
h2.section{font-size:24px;margin:36px 0 6px}
.section-sub{color:#9AAB9C;margin:0 0 18px}
.steps{list-style:none;margin:0;padding:0}
.steps li{display:flex;gap:16px;padding:16px 0;border-top:1px solid rgba(255,255,255,.09)}
.steps li:last-child{border-bottom:1px solid rgba(255,255,255,.09)}
.steps .n{font-size:30px;line-height:1;color:#2EE66B;min-width:34px;font-weight:800}
.steps h3{margin:0 0 2px;font-size:17px}
.steps p{margin:0;color:#B9C8BB;font-size:16px}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 8px}
.chip{font-size:14px;padding:6px 12px;border:1px solid rgba(255,255,255,.10);border-radius:999px;background:rgba(255,255,255,.04);color:#C9D6CB}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:0 0 20px}
.fig{background:#101A11;border:1px solid rgba(255,255,255,.09);border-radius:16px;padding:14px 16px}
.fig.wide{grid-column:1/-1}
.fig .lbl{font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#9AAB9C;margin:0 0 2px}
.fig .val{font-size:20px;font-weight:700;line-height:1.3}
.fig.wide .val{font-size:22px}
.risk{border:1px solid rgba(255,255,255,.09);border-left:4px solid #F0524D;border-radius:16px;background:#141A14;padding:16px 18px;margin:0 0 12px}
.risk h3{margin:0 0 6px;font-size:17px}
.risk ul{margin:0;padding-left:18px;color:#B9C8BB}
.risk .flip{font-size:14px;color:#9AAB9C;margin:8px 0 0}
.scorecard{border:1px solid rgba(255,255,255,.09);border-radius:16px;background:#101A11;padding:16px 20px;margin:0 0 20px;display:flex;justify-content:space-between;align-items:center;gap:16px;flex-wrap:wrap}
.scorecard .lbl{font-size:11px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#9AAB9C;margin:0 0 2px}
.scorecard .num{font-size:32px;font-weight:800;margin:0}
.scorecard .word{font-weight:700;margin:0}
.scorecard.low .num,.scorecard.low .word{color:#F0524D}
.metrics{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin:0 0 20px}
.metric{border:1px solid rgba(255,255,255,.09);border-radius:16px;background:#101A11;padding:16px 18px}
.metric .lbl{font-size:11px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#9AAB9C;margin:0 0 2px}
.metric .num{font-size:30px;font-weight:800;margin:0}
.metric .word{font-weight:700;margin:6px 0 0}
.metric .small{margin:8px 0 0}
.metric.calm .num{color:#2EE66B}
.metric.hot .num{color:#F0524D}
.simtag{display:inline-block;font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#9AAB9C;border:1px solid #9AAB9C;border-radius:999px;padding:2px 8px;margin-left:8px}
@media (max-width:560px){.metrics{grid-template-columns:1fr}.grid{grid-template-columns:1fr}}
.chart{border:1px solid rgba(255,255,255,.09);border-radius:20px;background:#101A11;padding:16px 20px;margin:0 0 20px}
.chart-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin:0 0 8px}
.chart h3{font-size:19px;margin:0}
.chart svg{width:100%;height:auto;display:block}
.chart .cap{font-size:14px;color:#9AAB9C;margin:8px 0 0}
.range-pills{display:flex;gap:6px}
.range-pills button{width:auto;display:inline-block;padding:6px 14px;font-size:14px;font-weight:700;background:transparent;color:#9AAB9C;border:1px solid rgba(255,255,255,.14);border-radius:999px;cursor:pointer}
.range-pills button.active{background:#2EE66B;color:#052012;border-color:#2EE66B}
.yourtag{display:inline-block;font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#2EE66B;border:1px solid #2EE66B;border-radius:999px;padding:2px 8px;margin-left:8px}
.okcard{border:1px solid rgba(46,230,107,.30);border-left:4px solid #2EE66B;border-radius:16px;background:rgba(46,230,107,.07);padding:16px 18px;margin:0 0 20px}
.warncard{border:1px solid rgba(245,181,68,.32);border-left:4px solid #F5B544;border-radius:16px;background:rgba(245,181,68,.07);padding:16px 18px;margin:0 0 20px}
.warncard h3,.okcard h3{margin:0 0 6px;font-size:17px}
.callout{border:1px solid rgba(255,255,255,.09);border-radius:16px;background:#101A11;padding:16px 18px;margin:0 0 20px}
.callout h3{margin:0 0 8px;font-size:19px}
.callout ul{margin:0;padding-left:18px}
.exit{border:1px solid rgba(255,255,255,.09);border-radius:16px;background:#101A11;padding:14px 16px;margin:0 0 12px}
.exit .row{display:flex;justify-content:space-between;gap:12px}
.exit .amt{font-weight:700}
.exit .sub{font-size:14px;color:#9AAB9C}
ol.sources{margin:0;padding-left:22px;font-size:14px;color:#B9C8BB}
ol.sources li{margin:0 0 6px}
ul.plain{margin:0;padding-left:18px}
ul.plain li{margin:0 0 4px}
.back{font-size:15px}
footer{border-top:1px solid rgba(255,255,255,.09);margin-top:40px;padding-top:16px;font-size:13px;color:#9AAB9C}
.muted{color:#9AAB9C}
.small{font-size:14px}
.site-header{background:rgba(7,13,8,.92);border-bottom:1px solid rgba(255,255,255,.09);position:sticky;top:0;z-index:10;backdrop-filter:blur(8px)}
.site-header-inner{max-width:1080px;margin:0 auto;padding:14px 20px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.brand{font-size:24px;font-weight:800;color:#F2F6F2;text-decoration:none;letter-spacing:-.02em}
.brand .dot{color:#2EE66B}
.site-nav{display:flex;align-items:center;gap:18px;font-size:15px}
.site-nav a{color:#B9C8BB;text-decoration:none}
.site-nav a:hover{color:#2EE66B}
.site-nav .nav-cta{color:#052012;background:#2EE66B;padding:8px 14px;border-radius:999px;font-weight:700}
.site-nav .nav-cta:hover{background:#3DF07D;color:#052012}
.site-footer{background:#0A0F0A;color:#9AAB9C}
.site-footer-inner{max-width:1080px;margin:0 auto;padding:32px 20px 40px}
.site-footer .brand{color:#F2F6F2}
.site-footer p{margin:8px 0;font-size:14px;line-height:1.6}
.site-footer a{color:#F2F6F2}
.site-footer nav{display:flex;flex-wrap:wrap;gap:6px 18px;margin:14px 0;font-size:14px}
.site-footer nav a{text-decoration:none}
.site-footer nav a:hover{color:#fff;text-decoration:underline}
.site-footer .fine{color:#6E7F70;font-size:13px}
.market-row{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px;margin:0 0 20px}
.mkt{display:block;background:#101A11;border:1px solid rgba(255,255,255,.09);border-radius:20px;padding:18px 20px;text-decoration:none;color:#F2F6F2}
.mkt:hover{border-color:rgba(46,230,107,.45)}
.mkt-top{display:flex;align-items:center;gap:10px;margin:0 0 12px}
.mkt-coin{width:40px;height:40px;border-radius:50%;background:rgba(46,230,107,.14);color:#2EE66B;display:flex;align-items:center;justify-content:center;font-size:18px;font-weight:800;flex:none}
.mkt-name{font-size:15px;font-weight:700;margin:0}
.mkt-price{font-size:26px;font-weight:800;margin:0 0 2px}
.mkt-change{font-size:14px;font-weight:700;margin:0 0 8px}
.mkt-change.up{color:#2EE66B}
.mkt-change.down{color:#F0524D}
.mkt-bear{font-size:14px;color:#9AAB9C;margin:0}
.spark{width:100%;height:48px;display:block;margin:12px 0 4px}
.asset{border:1px solid rgba(255,255,255,.09);border-radius:20px;background:#101A11;padding:18px 20px;margin:0 0 12px}
.asset-top{display:flex;justify-content:space-between;align-items:baseline;gap:12px;flex-wrap:wrap}
.asset h3{margin:0;font-size:18px}
.asset-name{font-size:17px;font-weight:700}
.asset-worth{font-weight:700;white-space:nowrap}
.asset-bear{font-size:14px;color:#9AAB9C;margin:6px 0 0}
.asset-bear.hot{color:#F0524D;font-weight:700}
.asset-worth.hot{color:#F0524D}
.asset .sub{font-size:14px;color:#9AAB9C}
`;

function layout({ title, body }) {
  return `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><link rel="icon" href="/icon.png"><style>${CSS}</style></head><body><header class="site-header"><div class="site-header-inner"><a class="brand" href="/">Dissent<span class="dot">.</span></a><nav class="site-nav"><a href="/how-it-works">How it works</a><a class="nav-cta" href="/investigate?mint=DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263">Try it with BONK</a></nav></div></header><div class="wrap">${body}</div><footer class="site-footer"><div class="site-footer-inner"><a class="brand" href="/">Dissent<span class="dot">.</span></a><p>An AI agent for Solana. CoinGecko tells you the price. Dissent tells you whether you can leave.</p><nav><a href="/">Home</a><a href="/how-it-works">How it works</a><a href="/track-record">Track record</a><a href="/investigate?mint=DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263">Try it with BONK</a><a href="https://github.com/Isaiah-54/dissent-agent">GitHub</a></nav><p class="fine">Data by CoinGecko API · One click derisk via Solana Actions (Blinks) · Built for the CoinGecko × Superteam Long Tail hackathon, AI Agents track.</p></div></footer></body></html>`;
}

const HOW_IT_WORKS = [
  {
    title: "Investigate",
    text: "Paste a wallet or a single token mint. Dissent pulls live CoinGecko and onchain data on the largest positions: price, liquidity, volume, holders and the real cost of selling.",
  },
  {
    title: "Verdict",
    text: "You get the case against holding, written as a memo: the argument, the key numbers, and the three facts that would kill the bear case.",
  },
  {
    title: "Watch",
    text: "Dissent watches the exact facts it named: a top holder selling, liquidity dropping, volume drying up.",
  },
  {
    title: "Act",
    text: "When a trigger fires, you get an alert and a one click derisk Blink that sells part of the position to USDC. You sign in your own wallet; nothing moves without you.",
  },
  {
    title: "Publish",
    text: "Every verdict is published as a shareable note, so the dissent is on the record.",
  },
];

// Homepage live sections: real application data, never decorative.
// Each renders from the watch store when a verdict exists, and says so
// plainly when nothing has been investigated yet.
function liveIntelligenceSection(latest, lastRun) {
  let html = `<div class="card"><h2>Live intelligence</h2>`;
  if (latest) {
    const bs = latest.bearStrength?.score;
    const alertCount = (latest.alerts || []).length;
    const sym = shownSymbol(latest.name, latest.symbol);
    html += `<p>Latest verdict: <a href="/investigate?mint=${esc(latest.mint)}">${esc(latest.name ?? latest.symbol ?? latest.mint)}</a>${sym ? ` (${esc(sym)})` : ""} — bear strength ${bs != null ? `${esc(String(bs))} out of 100` : "unknown"}.</p><p class="small muted">Last checked ${latest.updatedAt ? esc(fmtTime(latest.updatedAt)) : "unknown"} · ${alertCount} alert${alertCount === 1 ? "" : "s"} since the verdict · watching${lastRun ? ` · watch last ran ${esc(fmtTime(lastRun))}` : ""}.</p>`;
  } else {
    html += `<p>No verdicts watched yet. Investigate a token and the latest verdict appears here, with its bear strength and monitoring status.</p>`;
  }
  return `${html}</div>`;
}

function evidenceSection(latest) {
  let html = `<div class="card"><h2>Evidence, not opinions</h2>`;
  if (latest?.figures) {
    const f = latest.figures;
    if (latest.facts?.length) {
      html += `<p>The three facts that would prove the latest bear case wrong:</p><ul>${latest.facts.map((fact) => `<li>${esc(fact)}</li>`).join("")}</ul>`;
    }
    if (f.exit?.length) {
      const sym = shownSymbol(latest.name, latest.symbol);
      html += `<p>Exit simulation for <a href="/investigate?mint=${esc(latest.mint)}">${esc(latest.name ?? latest.symbol ?? latest.mint)}</a>${sym ? ` (${esc(sym)})` : ""}:</p><ul>${f.exit
        .map((e) => `<li>Selling $${esc(String(e.sizeUsd))} returns $${esc(String(e.receivedUsd))} (shortfall ${esc(String(e.shortfallPct))}%)</li>`)
        .join("")}</ul>`;
    }
    html += `<p><a href="/investigate?mint=${esc(latest.mint)}">Read the full verdict</a></p>`;
  } else {
    html += `<p>No evidence yet. Investigate a token and its sourced figures, exit simulation and the reasoning behind the verdict appear here.</p>`;
  }
  return `${html}</div>`;
}

function accountabilitySection(entries) {
  let html = `<div class="card"><h2>Accountability</h2>`;
  if (entries?.length) {
    html += `<p>What Dissent said, and what happened next:</p><ul>${entries
      .slice(0, 3)
      .map((e) => {
        const first = e.history?.[0];
        const last = e.history?.length ? e.history[e.history.length - 1] : null;
        const thenBs = first?.bearStrength;
        const nowBs = last?.bearStrength ?? e.bearStrength?.score;
        const alertCount = (e.alerts || []).length;
        const move = first && last && e.history?.length > 1 ? bearMoveText(first, last) : null;
        return `<li><a href="/investigate?mint=${esc(e.mint)}">${esc(e.name ?? e.symbol ?? e.mint)}</a> — bear strength ${thenBs != null ? esc(String(thenBs)) : "unknown"} at the verdict, ${nowBs != null ? esc(String(nowBs)) : "unknown"} now, ${alertCount} alert${alertCount === 1 ? "" : "s"}${move ? ` · ${esc(move)}` : ""}</li>`;
      })
      .join("")}</ul><p><a href="/track-record">See the full track record</a></p>`;
  } else {
    html += `<p>No verdicts on the record yet. Every investigation is watched and recorded, so the track record grows from the first verdict.</p>`;
  }
  return `${html}</div>`;
}

export function landingPage({ latest, entries, lastRun } = {}) {
  const body = `
<p class="kicker">An AI agent for Solana</p>
<h1 class="wordmark">Dissent<span class="dot">.</span></h1>
<p class="hero">CoinGecko tells you the price. Dissent tells you whether you can leave.</p>
<p class="lede">Paste a wallet or a single token. Dissent builds the strongest sourced bear case against each position and ranks the most dangerous at the top. Every number has a source. Every bear case comes with the three facts that would kill it. Then it watches those facts.</p>
${marketCards(entries)}
<div class="card"><h2>Check a whole wallet</h2><p>Paste a Solana wallet address. Dissent reads its token holdings, investigates the biggest ones, and ranks them by bear strength, strongest bear case first. Read only. No wallet connection required. Nothing signs.</p>
<form method="get" action="/portfolio">
<label for="address">Solana wallet address</label>
<input id="address" type="text" name="address" placeholder="Paste a wallet address" spellcheck="false" autocomplete="off" required>
<p style="margin-top:14px"><button type="submit">Rank my holdings</button></p>
</form></div>
<div class="card"><h2>Check a single token</h2>
<form id="mint-form" method="get" action="/investigate">
<label for="mint">Solana token mint or ticker</label>
<input id="mint" type="text" name="mint" placeholder="Paste a mint, or type a ticker like BONK" spellcheck="false" autocomplete="off" required>
<label for="size" style="margin-top:12px">How much would you sell? (USD, optional)</label>
<input id="size" type="number" name="size" min="10" max="1000000" step="1" placeholder="e.g. 5000" autocomplete="off">
<p class="status" id="status" hidden>Checking live CoinGecko data. This usually takes a few seconds.</p>
<p style="margin-top:14px"><button id="go" type="submit">Argue against it</button></p>
</form>
<p class="try">New here? <a href="#" id="try-bonk">Try it with BONK</a></p>
</div>
${liveIntelligenceSection(latest, lastRun)}
${evidenceSection(latest)}
${accountabilitySection(entries)}
<div class="card"><h2>How it works</h2><p>Five steps, every time. No number without a source.</p><p><a class="btn" href="/how-it-works">See how it works</a></p></div>
<script>
(function(){
  var f=document.getElementById('mint-form');
  if(!f) return;
  f.addEventListener('submit',function(){
    var b=document.getElementById('go');
    b.disabled=true; b.textContent='Investigating…';
    var s=document.getElementById('status'); if(s) s.hidden=false;
    // An empty optional size must not reach the URL as a stray &size=.
    var z=document.getElementById('size'); if(z && !z.value) z.disabled=true;
  });
  var t=document.getElementById('try-bonk');
  if(t) t.addEventListener('click',function(e){
    e.preventDefault();
    var i=document.getElementById('mint');
    i.value='DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
    f.requestSubmit();
  });
})();
</script>`;
  return layout({ title: "Dissent", body });
}

export function howItWorksPage() {
  const steps = HOW_IT_WORKS.map(
    (s, i) =>
      `<li><span class="n">${i + 1}</span><div><h3>${esc(s.title)}</h3><p>${esc(s.text)}</p></div></li>`
  ).join("");
  const body = `<p class="back"><a href="/">← Dissent</a></p>
<p class="kicker">How it works</p>
<h1 class="wordmark" style="font-size:34px">Five steps, every time.</h1>
<p class="lede">No number without a source.</p>
<ol class="steps">${steps}</ol>
<h2 class="section">What it checks</h2>
<div class="chips"><span class="chip">Price &amp; liquidity</span><span class="chip">Holder concentration</span><span class="chip">Exit depth</span><span class="chip">30 day history</span></div>
<h2 class="section">What it could not verify</h2>
<p class="small muted">If a figure cannot be sourced, Dissent says so. It never becomes a risk, and it never becomes a recommendation.</p>
<p><a class="btn btn-red" href="/investigate?mint=DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263">Try it with BONK</a></p>`;
  return layout({ title: "How it works · Dissent", body });
}

// Bear strength for a verdict: the inverted exit score, so the number
// points the same way as the name. Old saved verdicts carry only the
// exit score; derive bear strength from it the same way.
function bsOf(v) {
  if (!v) return null;
  if (v.bearStrength) return v.bearStrength;
  if (!v.exitScore) return null;
  return { score: 100 - v.exitScore.score, label: v.exitScore.label, parts: v.exitScore.parts ?? [] };
}

// Data Confidence for a verdict. Old saved verdicts carry no stored
// confidence; compute it from the stored figures, same formula, so the
// line reads the same.
function dcOf(v) {
  if (!v) return null;
  if (v.dataConfidence) return v.dataConfidence;
  if (!v.figures) return null;
  return dataConfidence(v.figures);
}

// The bear case, then vs now, from recorded snapshots only: whether
// the case strengthened or weakened between two checks, with the dates.
// Never a prediction, only the two recorded numbers.
function pointsWord(n) {
  return n === 1 ? "1 point" : `${n} points`;
}
function bearMoveText(first, last) {
  if (first?.bearStrength == null || last?.bearStrength == null) return null;
  const diff = last.bearStrength - first.bearStrength;
  if (diff > 0) return `The bear case strengthened by ${pointsWord(diff)}, from ${first.bearStrength} on ${fmtTime(first.at)} to ${last.bearStrength} on ${fmtTime(last.at)}.`;
  if (diff < 0) return `The bear case weakened by ${pointsWord(Math.abs(diff))}, from ${first.bearStrength} on ${fmtTime(first.at)} to ${last.bearStrength} on ${fmtTime(last.at)}.`;
  return `The bear case is unchanged at ${last.bearStrength}, first recorded on ${fmtTime(first.at)} and last checked on ${fmtTime(last.at)}.`;
}

// A simulated event is labelled, never mixed silently with real ones.
function simTag(item) {
  return item?.simulated ? ` <span class="simtag">simulated</span>` : "";
}

// The score breakdown as plain text: the deductions that built the
// number, or "no deductions" on a clean pass.
function scorePartsText(parts) {
  if (!parts?.length) return "no deductions";
  return parts
    .map((p) => (p.points == null ? p.label.toLowerCase() : `${p.label.toLowerCase()} ${p.points}`))
    .join(", ");
}

// The three independent metrics as dashboard cards, each with its
// parts breakdown. Exit Health is how easily you can leave; Bear
// Strength is the independent case against holding; Data Confidence
// is how complete the evidence is, with the missing sources named.
function metricsSection(v, bs) {
  const eh = v.exitScore;
  const dc = dcOf(v);
  if (!bs && !eh && !dc) return "";
  const card = (title, metric, note, cls) => {
    if (!metric) return "";
    return `<div class="metric${cls ? ` ${cls}` : ""}"><p class="lbl">${esc(title)}</p><p class="num">${esc(String(metric.score))} / 100</p><p class="word">${esc(metric.label)}</p><p class="small muted">${esc(note)}</p></div>`;
  };
  const ehNote = eh ? `Exit health ${eh.score} out of 100: ${scorePartsText(eh.parts)}.` : "";
  const bsNote = bs ? `Bear strength ${bs.score} out of 100: ${scorePartsText(bs.parts)}.` : "";
  const dcNote = dc
    ? `Data confidence ${dc.score} out of 100: ${dc.parts?.length ? scorePartsText(dc.parts) : "no evidence sources present"}.${dc.missing?.length ? ` Missing: ${dc.missing.join(", ")}.` : ""}`
    : "";
  // The number takes the colour of what it means: green when the exit
  // is easy or the evidence is solid, red when the case against
  // holding is strong or the evidence is thin.
  const ehCls = eh ? (eh.score >= 80 ? "calm" : eh.score < 40 ? "hot" : "") : "";
  const bsCls = bs ? (bs.score >= 40 ? "hot" : bs.score < 20 ? "calm" : "") : "";
  const dcCls = dc ? (dc.score >= 80 ? "calm" : dc.score < 40 ? "hot" : "") : "";
  return `<div class="metrics">${card("Exit health", eh, ehNote, ehCls)}${card("Bear strength", bs, bsNote, bsCls)}${card("Data confidence", dc, dcNote, dcCls)}</div>`;
}

function figureGrid(f) {
  const cells = [];
  cells.push(
    `<div class="fig wide"><p class="lbl">Price</p><p class="val break" data-figure="priceUsd">${esc(fmtPrice(f.priceUsd))}</p></div>`
  );
  const add = (key, label, value) => {
    if (value === null || value === undefined) return;
    cells.push(
      `<div class="fig"><p class="lbl">${esc(label)}</p><p class="val break" data-figure="${esc(key)}">${esc(value)}</p></div>`
    );
  };
  add("marketCapUsd", "Market cap", usd(f.marketCapUsd));
  add("liquidityUsd", "Liquidity", usd(f.liquidityUsd));
  add("volume24hUsd", "24h volume", usd(f.volume24hUsd));
  add("change30dPct", "30 day change", changeWord(f.change30dPct));
  add("drawdown30dPct", "30 day drawdown", f.drawdown30dPct != null ? `${f.drawdown30dPct}%` : null);
  add("volatility30dPct", "Daily volatility, 30 days", f.volatility30dPct != null ? `${f.volatility30dPct}%` : null);
  add("top10SharePct", "Top 10 accounts", f.top10SharePct != null ? `${f.top10SharePct}%` : null);
  add("turnover24h", "Volume / liquidity", f.turnover24h != null ? `${Math.round(f.turnover24h * 100) / 100}×` : null);
  return `<div class="grid">${cells.join("")}</div>`;
}

function exitSection(f) {
  if (f.noExitRoute) {
    return `<div class="warncard"><h3>No way out right now: no route to sell</h3><p>Jupiter found no route to sell this token at any size. That is a verified fact, not a missing one.</p></div>`;
  }
  if (!f.exit?.length) return "";
  const round2 = (n) => Math.round(Number(n) * 100) / 100;
  const hasGain = f.exit.some((e) => e.shortfallPct != null && e.shortfallPct < 0);
  const rows = f.exit
    .map((e) => {
      const shortfall =
        e.shortfallPct == null
          ? "shortfall unknown"
          : e.shortfallPct < 0
            ? `Gain ${round2(Math.abs(e.shortfallPct))}%`
            : `Shortfall ${round2(e.shortfallPct)}%`;
      const impact =
        e.priceImpactPct == null
          ? null
          : e.priceImpactPct < 0
            ? `price impact ${round2(Math.abs(e.priceImpactPct))}% better`
            : `price impact ${round2(e.priceImpactPct)}%`;
      return `<div class="exit"><div class="row"><span class="amt">Selling $${esc(String(e.sizeUsd))}${f.yourSizeUsd === e.sizeUsd ? `<span class="yourtag">Your amount</span>` : ""}</span><span class="amt">returns ${usd(e.receivedUsd)}</span></div><p class="sub">${esc(shortfall)}${impact ? ` · ${esc(impact)}` : ""}${e.route?.length ? ` · via ${esc(e.route.join(", "))}` : ""}</p></div>`;
    })
    .join("");
  // A quote can return slightly more than the spot value when the route
  // price is better than the reference price. Say so, or "Gain" reads
  // as a mistake.
  const gainNote = hasGain
    ? `<p class="small muted">A quote can return slightly more than the spot value when the route price is better than the reference price.</p>`
    : "";
  return `<h2 class="section">What selling actually returns</h2>${rows}${gainNote}`;
}

export function verdictPage(v, { shareUrl, blink, watch } = {}) {
  const f = v.figures || {};
  const checkedAt = v.calls?.length ? v.calls[v.calls.length - 1].at : null;
  const checkedLabel = checkedAt ? fmtTime(checkedAt) : null;
  const bs = bsOf(v);
  const sym = shownSymbol(f.name, f.symbol);
  let body = `<p class="back"><a href="/">← Dissent</a></p>
<p class="kicker">Dissent verdict</p>
<h1 class="wordmark" style="font-size:34px">${esc(f.name ?? v.mint)}${sym ? ` <span class="muted" style="font-size:22px">(${esc(sym)})</span>` : ""}</h1>
<p class="mono small muted break">Mint ${esc(v.mint)}</p>
${v.resolvedFrom ? `<p class="small muted">Resolved ${esc(v.resolvedFrom)} to this mint.</p>` : ""}
${checkedLabel ? `<p class="small muted">Checked ${esc(checkedLabel)} · live CoinGecko data</p>` : ""}${metricsSection(v, bs)}`;
  body += figureGrid(f);
  if (f.top10SharePct != null) {
    body += `<p class="small muted">Top 10 accounts are token accounts, which can include pools, exchanges and contracts, not necessarily 10 people.</p>`;
  }
  body += historyChart(f);
  body += exitSection(f);
  if (v.risks?.length) {
    const risks = v.risks
      .map(
        (r) =>
          `<div class="risk"><h3>${esc(r.rank)}. ${esc(r.title)}</h3><ul>${(r.figures || [])
            .map((fig) => `<li>${esc(fig.label)}: <strong>${esc(fig.value)}</strong></li>`)
            .join("")}</ul>${r.confidence ? `<p class="small muted">Confidence: ${esc(r.confidence)}${r.confidenceNote ? ` — ${esc(r.confidenceNote)}` : ""}</p>` : ""}${r.flipsIf ? `<p class="flip">What would flip it: ${esc(r.flipsIf)}</p>` : ""}</div>`
      )
      .join("");
    body += `<h2 class="section">The case against holding</h2>${v.caseAgainst ? `<p>${esc(v.caseAgainst)}</p>` : ""}${risks}`;
  } else if (v.bestCase?.length) {
    body += `<div class="callout"><h3>The best case against it</h3><p>Nothing crossed a risk line. The strongest case the live numbers support is:</p><ul>${v.bestCase
      .map((b) => `<li>${esc(b)}</li>`)
      .join("")}</ul></div>`;
  } else {
    body += `<div class="okcard"><h3>Current data does not support a strong bear case</h3><p>This token passes the checks Dissent can verify. That is not a buy recommendation, it is an absence of evidence against it.</p></div>`;
  }
  if (v.facts?.length) {
    body += `<div class="callout"><h3>The three facts that would prove you wrong</h3><ul>${v.facts
      .map((f) => `<li>${esc(f)}</li>`)
      .join("")}</ul></div>`;
  }
  if (v.figures?.security) {
    body += securitySection(v.figures.security);
  }
  if (watch) {
    body += watchSection(watch);
  }
  if (v.couldNotVerify?.length) {
    body += `<h2 class="section">What Dissent could not verify</h2><ul class="plain">${v.couldNotVerify
      .map((c) => `<li>${esc(c)}</li>`)
      .join("")}</ul>`;
  }
  if (blink) {
    body += `<div class="card"><h2>Act on it</h2><p>${esc(blink.description)}</p><p><a class="btn btn-red" href="${esc(blink.links.actions[0].href)}">${esc(blink.label)}</a></p><p class="small muted">Opens the Solana Action. You sign in your own wallet; nothing moves without you.</p></div>`;
  }
  if (shareUrl) {
    const shortUrl = String(shareUrl).replace(/^https?:\/\//, "");
    body += `<p class="small">Share this verdict: <a href="${esc(shareUrl)}">${esc(shortUrl)}</a></p>`;
  }
  if (v.calls?.length) {
    body += `<h2 class="section">Sources: ${v.calls.length} live calls</h2><p class="section-sub">Every figure above traces to one of these calls.</p><ol class="sources">${v.calls
      .map((c) => `<li class="break"><span class="mono">[${esc(c.id)}]</span> <a href="${esc(c.url)}">${esc(c.endpoint)}</a> <span class="muted">(${esc(fmtTime(c.at))})</span></li>`)
      .join("")}</ol>`;
  }
  return layout({ title: `${f.name ?? f.symbol ?? v.mint} verdict · Dissent`, body });
}

// A downgrade, shown where the track record lives: Dissent's own call
// got weaker, so the page says so plainly, with the numbers and the date.
function downgradeBlock(name, downgrades) {
  if (!downgrades?.length) return "";
  const rows = downgrades
    .map(
      (d) =>
        `<p>Bear strength fell from ${esc(String(d.from))}${d.fromLabel ? ` (${esc(d.fromLabel)})` : ""} to ${esc(String(d.to))}${d.toLabel ? ` (${esc(d.toLabel)})` : ""} on ${esc(fmtTime(d.at))}, a fall of ${esc(String(d.drop))} points.${simTag(d)}</p>`
    )
    .join("");
  return `<div class="warncard"><h3>Dissent was wrong about ${esc(name)}</h3>${rows}<p>The earlier bear case was too strong, and the record keeps the miss.</p></div>`;
}

// The watch history for one token: what the autonomous loop has seen
// since the verdict. Only rendered when a watch entry exists.
function watchSection(watch) {
  const history = watch.history || [];
  const first = history[0];
  const last = history.length ? history[history.length - 1] : null;
  const alerts = watch.alerts || [];
  let html = `<div class="card"><h2 class="section">Dissent is watching this token</h2><p class="section-sub">The verdict's facts became monitoring rules. The watch investigates this token again on a schedule and records an alert when a trigger fires.</p>`;
  if (first?.bearStrength != null && last?.bearStrength != null && history.length > 1) {
    html += `<p>Bear strength was ${esc(String(first.bearStrength))} at the verdict, ${esc(String(last.bearStrength))} now.</p>`;
    const move = bearMoveText(first, last);
    if (move) html += `<p>${esc(move)}</p>`;
    // Then vs now on the watched numbers, from the stored snapshots.
    const changes = [];
    const money = (n) => `$${Math.round(n).toLocaleString("en-US")}`;
    const pctChange = (a, b) => {
      if (!Number.isFinite(a) || !Number.isFinite(b) || a === 0) return null;
      return Math.round(((b - a) / a) * 1000) / 10;
    };
    const liq = pctChange(first.liquidityUsd, last.liquidityUsd);
    if (liq != null && liq !== 0) changes.push(`Liquidity ${money(first.liquidityUsd)} to ${money(last.liquidityUsd)} (${liq > 0 ? "+" : ""}${liq}%)`);
    const vol = pctChange(first.volume24hUsd, last.volume24hUsd);
    if (vol != null && vol !== 0) changes.push(`24h volume ${money(first.volume24hUsd)} to ${money(last.volume24hUsd)} (${vol > 0 ? "+" : ""}${vol}%)`);
    if (Number.isFinite(first.top10SharePct) && Number.isFinite(last.top10SharePct) && first.top10SharePct !== last.top10SharePct) {
      changes.push(`Top 10 accounts ${first.top10SharePct}% to ${last.top10SharePct}%`);
    }
    if (changes.length) html += `<ul class="plain">${changes.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>`;
  }
  html += downgradeBlock(watch.name ?? watch.symbol ?? "this token", watch.downgrades);
  if (alerts.length) {
    html += `<ul class="plain">${alerts
      .map(
        (a) =>
          `<li><strong>${esc(a.label)}</strong>${a.bearStrength != null ? ` · bear strength ${esc(String(a.bearStrength))} then` : ""} · ${esc(fmtTime(a.at))}${simTag(a)}</li>`
      )
      .join("")}</ul>`;
  } else if (last?.at) {
    html += `<p class="small muted">No alerts since the verdict. Last check ${esc(fmtTime(last.at))}.</p>`;
  }
  return `${html}</div>`;
}

function securitySection(s) {
  const mint = s.mintAuthoritySet ? "Set — more supply can be minted" : "Renounced";
  const freeze = s.freezeAuthoritySet ? "Set — accounts can be frozen" : "Renounced";
  let html = `<h2 class="section">Security</h2><p class="section-sub">RugCheck report, checked ${esc(fmtTime(s.at))}.</p><ul class="plain"><li>Mint authority: <strong>${esc(mint)}</strong></li><li>Freeze authority: <strong>${esc(freeze)}</strong></li>`;
  if (s.scoreNormalised != null) {
    html += `<li>RugCheck risk score: <strong>${esc(String(s.scoreNormalised))} / 100</strong> (higher means more risk flags)</li>`;
  }
  if (s.totalHolders != null) html += `<li>Total holders: <strong>${esc(Number(s.totalHolders).toLocaleString("en-US"))}</strong></li>`;
  html += `</ul>`;
  if (s.risks?.length) {
    html += `<ul class="plain">${s.risks
      .map((r) => `<li><strong>${esc(r.name)}</strong> (${esc(r.level)})${r.description ? ` — ${esc(r.description)}` : ""}</li>`)
      .join("")}</ul>`;
  } else {
    html += `<p class="small muted">RugCheck lists no risk flags for this token.</p>`;
  }
  if (s.rugged) html += `<p><strong>RugCheck flags this token as rugged.</strong></p>`;
  return html;
}

export function trackRecordPage(entries, lastRun) {
  let body = `<p class="back"><a href="/">← Dissent</a></p>
<p class="kicker">The track record</p>
<h1 class="wordmark" style="font-size:34px">What Dissent said, and what happened next</h1>
<p class="lede">Every verdict Dissent publishes is watched. The watch investigates each token again on a schedule, compares the numbers with the verdict, and records an alert when a trigger fires. This page is the record.</p>`;
  if (lastRun) body += `<p class="small muted">Last watch run ${esc(fmtTime(lastRun))}.</p>`;
  if (!entries.length) {
    body += `<div class="okcard"><h3>Nothing watched yet</h3><p>Investigate a token and Dissent starts watching it from that verdict.</p></div>`;
  } else {
    body += entries
      .map((e) => {
        const first = e.history?.[0];
        const last = e.history?.length ? e.history[e.history.length - 1] : null;
        const thenBs = first?.bearStrength;
        const nowBs = last?.bearStrength ?? e.bearStrength?.score;
        const alertCount = (e.alerts || []).length;
        const sym = shownSymbol(e.name, e.symbol);
        const move = first && last && e.history.length > 1 ? bearMoveText(first, last) : null;
        // Per re-check, from the recorded snapshots only: how the bear
        // case moved at each check after the verdict.
        const rechecks = (e.history || []).slice(1).map((snap, i) => {
          const prevSnap = e.history[i];
          if (prevSnap?.bearStrength == null || snap?.bearStrength == null) return null;
          const diff = snap.bearStrength - prevSnap.bearStrength;
          const word = diff > 0 ? `strengthened by ${pointsWord(diff)}` : diff < 0 ? `weakened by ${pointsWord(Math.abs(diff))}` : "unchanged";
          return `<li>Re-check on ${esc(fmtTime(snap.at))}: bear strength ${esc(String(snap.bearStrength))}, ${word} since ${esc(fmtTime(prevSnap.at))}.${simTag(snap)}</li>`;
        }).filter(Boolean);
        const recentAlerts = (e.alerts || []).slice(0, 3).map(
          (a) => `<li><strong>${esc(a.label)}</strong>${a.bearStrength != null ? ` · bear strength ${esc(String(a.bearStrength))} then` : ""} · ${esc(fmtTime(a.at))}${simTag(a)}</li>`
        ).join("");
        return `<div class="card"><h2><a href="/investigate?mint=${esc(e.mint)}">${esc(e.name ?? e.symbol ?? e.mint)}</a>${sym ? ` <span class="muted" style="font-size:16px">(${esc(sym)})</span>` : ""}</h2>
<p>Bear strength ${thenBs != null ? esc(String(thenBs)) : "unknown"} at the verdict, ${nowBs != null ? esc(String(nowBs)) : "unknown"} now.</p>
${move ? `<p>${esc(move)}</p>` : ""}
${rechecks.length ? `<ul class="plain">${rechecks.join("")}</ul>` : ""}
${downgradeBlock(e.name ?? e.symbol ?? e.mint, e.downgrades)}
${recentAlerts ? `<ul class="plain">${recentAlerts}</ul>` : ""}
<p class="small muted">${alertCount} alert${alertCount === 1 ? "" : "s"} · last checked ${e.updatedAt ? esc(fmtTime(e.updatedAt)) : "unknown"}</p></div>`;
      })
      .join("");
  }
  return layout({ title: "Track record · Dissent", body });
}

// Fallback for verdict files saved as markdown only (no JSON alongside).
export function verdictTextPage(mdText, title) {
  const lines = String(mdText || "").split("\n");
  const heading = lines[0]?.startsWith("# ") ? lines[0].slice(2) : title || "Verdict";
  const rest = lines[0]?.startsWith("# ") ? lines.slice(1).join("\n") : mdText;
  const body = `<p class="back"><a href="/">← Dissent</a></p>
<p class="kicker">Dissent verdict</p>
<h1 class="wordmark" style="font-size:34px">${esc(heading)}</h1>
<div class="card"><p class="break" style="white-space:pre-wrap;margin:0">${esc(rest)}</p></div>`;
  return layout({ title: `${heading} · Dissent`, body });
}

// The memo's key numbers for one holding, from its live figures. A number
// that could not be sourced is left out rather than guessed.
function memoKeyNumbers(f) {
  const items = [];
  if (f.top10SharePct != null) items.push(`Top 10 accounts: <strong>${f.top10SharePct}%</strong>`);
  const e10 = (f.exit || []).find((e) => e.sizeUsd === 10000);
  if (f.noExitRoute) items.push(`Exit cost for $10,000: <strong>no route to sell</strong>`);
  else if (e10?.shortfallPct != null)
    items.push(
      e10.shortfallPct < 0
        ? `Exit for $10,000: <strong>gain ${Math.round(Math.abs(e10.shortfallPct) * 100) / 100}%</strong>`
        : `Exit cost for $10,000: <strong>${e10.shortfallPct}% shortfall</strong>`
    );
  if (f.turnover24h != null)
    items.push(`24h volume / liquidity: <strong>${Math.round(f.turnover24h * 100) / 100}x</strong>`);
  if (f.change30dPct != null) items.push(`30 day performance: <strong>${changeWord(f.change30dPct)}</strong>`);
  if (!items.length) return "";
  return `<ul>${items.map((i) => `<li>${i}</li>`).join("")}</ul>`;
}

// Portfolio verdict: the wallet's holdings ranked by bear strength, lowest
// first. The top three get expanded adversarial memos. Holdings whose
// investigation failed are shown with the error, not dropped.
export function portfolioPage(address, result) {
  const { holdings, investigated, rest, totalValueUsd } = result;
  const short = (m) => (m && m.length > 12 ? `${m.slice(0, 6)}…${m.slice(-4)}` : m);
  let body = `<p class="back"><a href="/">← Dissent</a></p>
<p class="kicker">Portfolio verdict</p>
<h1 class="wordmark" style="font-size:34px">Your wallet, ranked by bear strength</h1>
<p class="mono small muted break">${esc(address)}</p>`;
  if (!holdings.length) {
    body += `<div class="card"><h2>No significant holdings found</h2><p>This wallet holds no SPL tokens worth $1 or more. Dissent ranks only holdings it can price, so dust and unpriced tokens do not appear.</p></div>`;
    return layout({ title: "Portfolio verdict · Dissent", body });
  }
  const worst = investigated.find((h) => h.verdict?.ok && bsOf(h.verdict));
  const wbs = worst ? bsOf(worst.verdict) : null;
  body += `<p class="lede">${holdings.length} holding${holdings.length === 1 ? "" : "s"} worth ${usd(totalValueUsd)}. Investigated the top ${investigated.length} by value.${worst && wbs ? ` The strongest bear case is ${esc(worst.verdict.figures?.name ?? short(worst.mint))}: bear strength ${wbs.score} / 100, ${esc(wbs.label.toLowerCase())}.` : ""}</p>`;
  // One ranked list, not two: the top three successful rows expand into
  // full memos and the rest stay compact, so nothing is repeated. Every
  // holding is an asset card with its own sparkline from the 30 day
  // closes, most dangerous first.
  body += `<h2 class="section">All investigated, ranked by bear strength</h2>`;
  let expanded = 0;
  for (const h of investigated) {
    const v = h.verdict;
    if (!v?.ok) {
      body += `<div class="asset"><div class="asset-top"><span class="asset-name">${esc(short(h.mint))}</span><span class="asset-worth">worth ${usd(h.valueUsd)}</span></div><p class="sub">Could not investigate: ${esc(v?.error ?? "unknown")}</p></div>`;
      continue;
    }
    if (expanded < 3) {
      expanded += 1;
      const bs = bsOf(v);
      const f = v.figures || {};
      const keyNums = memoKeyNumbers(f);
      const sym = shownSymbol(f.name, f.symbol);
      const facts = (v.facts || []).length
        ? `<p><strong>The three facts that would prove you wrong</strong></p><ul>${v.facts.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`
        : "";
      const hot = bs && bs.score >= 40 ? " hot" : "";
      body += `<div class="asset"><div class="asset-top"><h3>${esc(f.name ?? short(h.mint))}${sym ? ` (${esc(sym)})` : ""}</h3><span class="asset-worth">Worth ${usd(h.valueUsd)}</span></div><p class="asset-bear${hot}">Bear strength ${bs ? `${bs.score} / 100, ${esc(bs.label)}` : "unknown"}</p>${sparkline(f.history30d)}<p><strong>The case against holding:</strong> ${esc(v.caseAgainst ?? "Current data does not support a strong bear case.")}</p>${keyNums ? `<p><strong>Key numbers</strong></p>${keyNums}` : ""}${facts}<p><a href="/investigate?mint=${esc(h.mint)}">Full verdict →</a></p></div>`;
      continue;
    }
    const cleanLine = v.bestCase?.[0] ?? "Current data does not support a strong bear case";
    const bs = bsOf(v);
    const sym = shownSymbol(v.figures?.name, v.figures?.symbol);
    const hot = bs && bs.score >= 40 ? " hot" : "";
    body += `<div class="asset"><div class="asset-top"><span class="asset-name">${esc(v.figures?.name ?? short(h.mint))}${sym ? ` (${esc(sym)})` : ""}</span><span class="asset-worth${hot}">Bear strength ${bs ? `${bs.score} / 100` : "unknown"}</span></div>${sparkline(v.figures?.history30d)}<p class="sub">Worth ${usd(h.valueUsd)} · ${bs ? esc(bs.label) : ""}${v.risks?.length ? ` · ${esc(v.risks[0].title)}` : ` · ${esc(cleanLine)}`} · <a href="/investigate?mint=${esc(h.mint)}">Full verdict →</a></p></div>`;
  }
  if (rest.length) {
    body += `<h2 class="section">Also held, not investigated</h2><p class="small muted">Only the top ${investigated.length} by value are investigated. Investigate any of these from its link.</p><ul class="plain">${rest.map((h) => `<li><a href="/investigate?mint=${esc(h.mint)}"><span class="mono">${esc(short(h.mint))}</span></a> · worth ${usd(h.valueUsd)}</li>`).join("")}</ul>`;
  }
  body += `<p class="small muted">Dissent never recommends buying or selling. It only builds the case against and watches the conditions that would force it to drop that case.</p>`;
  return layout({ title: "Portfolio verdict · Dissent", body });
}

export function errorPage(code, heading, message) {
  const body = `<p class="back"><a href="/">← Dissent</a></p>
<p class="kicker">Error ${esc(String(code))}</p>
<h1 class="wordmark" style="font-size:34px">${esc(heading)}</h1>
<p class="lede">${esc(message)}</p>
<p><a class="btn" href="/">Back to Dissent</a></p>`;
  return layout({ title: `${code} · ${heading} · Dissent`, body });
}
