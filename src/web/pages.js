// Dissent web pages — one shared design for the local server and Vercel.
//
// Editorial light theme, mobile-first: every page fits a 390px phone
// with no sideways scroll. No external assets, no dependencies — the CSS
// is inline so the pages work identically on localhost and on Vercel.
// All user-visible text is en-GB.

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
body{margin:0;background:#FAF8F3;background-image:radial-gradient(900px 300px at 50% -90px,rgba(180,35,24,.10),rgba(180,35,24,0) 70%),linear-gradient(180deg,#F5EDDD,#FAF8F3 260px);color:#1B1E23;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:17px;line-height:1.6}
a{color:#B42318}
.wrap{max-width:680px;margin:0 auto;padding:0 20px 72px}
.mono{font-family:ui-monospace,'SF Mono',Menlo,Consolas,monospace}
.break{overflow-wrap:anywhere;word-break:break-word}
.kicker{margin:28px 0 6px;font-size:12px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:#5C6470}
.wordmark{font-family:Georgia,'Times New Roman',serif;font-size:44px;line-height:1.05;font-weight:700;margin:0 0 8px}
.wordmark .dot{color:#B42318}
.hero{font-family:Georgia,'Times New Roman',serif;font-size:29px;line-height:1.25;font-weight:700;margin:18px 0 12px}
.lede{font-size:18px;color:#3A4149;margin:0 0 24px}
.card{background:#fff;border:1px solid #E4DED2;border-radius:14px;padding:20px;margin:0 0 20px}
.card h2{font-family:Georgia,'Times New Roman',serif;font-size:22px;margin:0 0 10px}
.card p{margin:0 0 12px}
.card p:last-child{margin-bottom:0}
label{display:block;font-size:14px;font-weight:600;margin:0 0 6px}
input[type=text]{width:100%;padding:14px;font-size:16px;border:1px solid #C9C2B4;border-radius:10px;background:#fff;color:#1B1E23}
input[type=text]:focus{outline:2px solid #B42318;outline-offset:1px;border-color:#B42318}
button,.btn{display:block;width:100%;padding:14px 18px;font-size:17px;font-weight:700;text-align:center;color:#fff;background:#1B1E23;border:0;border-radius:10px;cursor:pointer;text-decoration:none}
button:disabled{opacity:.6;cursor:wait}
button:hover:not(:disabled),.btn:hover{background:#B42318}
.btn-red{background:#B42318}
.btn-red:hover{background:#8F1B12}
.status{margin:12px 0 0;font-size:15px;color:#5C6470}
.try{margin:14px 0 0;font-size:15px;text-align:center}
h2.section{font-family:Georgia,'Times New Roman',serif;font-size:24px;margin:36px 0 6px}
.section-sub{color:#5C6470;margin:0 0 18px}
.steps{list-style:none;margin:0;padding:0}
.steps li{display:flex;gap:16px;padding:16px 0;border-top:1px solid #E4DED2}
.steps li:last-child{border-bottom:1px solid #E4DED2}
.steps .n{font-family:Georgia,'Times New Roman',serif;font-size:30px;line-height:1;color:#B42318;min-width:34px}
.steps h3{margin:0 0 2px;font-size:17px}
.steps p{margin:0;color:#3A4149;font-size:16px}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 8px}
.chip{font-size:14px;padding:6px 12px;border:1px solid #E4DED2;border-radius:999px;background:#fff;color:#3A4149}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:0 0 20px}
.fig{background:#fff;border:1px solid #E4DED2;border-radius:12px;padding:14px 16px}
.fig.wide{grid-column:1/-1}
.fig .lbl{font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#5C6470;margin:0 0 2px}
.fig .val{font-size:20px;font-weight:700;line-height:1.3}
.fig.wide .val{font-size:22px}
.risk{border:1px solid #E4DED2;border-left:4px solid #B42318;border-radius:12px;background:#fff;padding:16px 18px;margin:0 0 12px}
.risk h3{margin:0 0 6px;font-size:17px}
.risk ul{margin:0;padding-left:18px;color:#3A4149}
.okcard{border:1px solid #B7E4C7;border-left:4px solid #067647;border-radius:12px;background:#ECFDF3;padding:16px 18px;margin:0 0 20px}
.warncard{border:1px solid #FEDF89;border-left:4px solid #B54708;border-radius:12px;background:#FFFAEB;padding:16px 18px;margin:0 0 20px}
.warncard h3,.okcard h3{margin:0 0 6px;font-size:17px}
.callout{border:1px solid #E4DED2;border-radius:12px;background:#fff;padding:16px 18px;margin:0 0 20px}
.callout h3{font-family:Georgia,'Times New Roman',serif;margin:0 0 8px;font-size:19px}
.callout ul{margin:0;padding-left:18px}
.exit{border:1px solid #E4DED2;border-radius:12px;background:#fff;padding:14px 16px;margin:0 0 12px}
.exit .row{display:flex;justify-content:space-between;gap:12px}
.exit .amt{font-weight:700}
.exit .sub{font-size:14px;color:#5C6470}
ol.sources{margin:0;padding-left:22px;font-size:14px;color:#3A4149}
ol.sources li{margin:0 0 6px}
ul.plain{margin:0;padding-left:18px}
ul.plain li{margin:0 0 4px}
.back{font-size:15px}
footer{border-top:1px solid #E4DED2;margin-top:40px;padding-top:16px;font-size:13px;color:#5C6470}
.muted{color:#5C6470}
.small{font-size:14px}
.site-header{background:rgba(250,248,243,.94);border-bottom:1px solid #E4DED2}
.site-header-inner{max-width:680px;margin:0 auto;padding:14px 20px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.brand{font-family:Georgia,'Times New Roman',serif;font-size:24px;font-weight:700;color:#1B1E23;text-decoration:none}
.brand .dot{color:#B42318}
.site-nav{display:flex;align-items:center;gap:18px;font-size:15px}
.site-nav a{color:#3A4149;text-decoration:none}
.site-nav a:hover{color:#B42318}
.site-nav .nav-cta{color:#fff;background:#B42318;padding:8px 14px;border-radius:999px;font-weight:700}
.site-nav .nav-cta:hover{background:#8F1B12;color:#fff}
.site-footer{background:#1B1E23;color:#C9C2B4}
.site-footer-inner{max-width:680px;margin:0 auto;padding:32px 20px 40px}
.site-footer .brand{color:#FAF8F3}
.site-footer p{margin:8px 0;font-size:14px;line-height:1.6}
.site-footer a{color:#FAF8F3}
.site-footer nav{display:flex;flex-wrap:wrap;gap:6px 18px;margin:14px 0;font-size:14px}
.site-footer nav a{text-decoration:none}
.site-footer nav a:hover{color:#fff;text-decoration:underline}
.site-footer .fine{color:#8A8578;font-size:13px}
`;

function layout({ title, body }) {
  return `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><link rel="icon" href="/icon.png"><style>${CSS}</style></head><body><header class="site-header"><div class="site-header-inner"><a class="brand" href="/">Dissent<span class="dot">.</span></a><nav class="site-nav"><a href="/how-it-works">How it works</a><a class="nav-cta" href="/investigate?mint=DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263">Try it with BONK</a></nav></div></header><div class="wrap">${body}</div><footer class="site-footer"><div class="site-footer-inner"><a class="brand" href="/">Dissent<span class="dot">.</span></a><p>An AI agent for Solana. Before you buy a token, hear the case against it, with live numbers.</p><nav><a href="/">Home</a><a href="/how-it-works">How it works</a><a href="/investigate?mint=DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263">Try it with BONK</a><a href="https://github.com/Isaiah-54/dissent-agent">GitHub</a></nav><p class="fine">Data by CoinGecko API · One click derisk via Solana Actions (Blinks) · Built for the CoinGecko × Superteam Long Tail hackathon, AI Agents track.</p></div></footer></body></html>`;
}

const HOW_IT_WORKS = [
  {
    title: "Investigate",
    text: "Paste a Solana token mint. Dissent pulls live CoinGecko and onchain data: price, liquidity, volume, holders and the real cost of selling.",
  },
  {
    title: "Verdict",
    text: "You get the strongest sourced bear case: the risks, each with its number and its source, plus the three facts that would prove the bear case wrong.",
  },
  {
    title: "Watch",
    text: "Dissent sets its own triggers from the verdict: a top holder selling, liquidity dropping, volume drying up, and keeps watching.",
  },
  {
    title: "Act",
    text: "When a trigger fires, you get an alert and a one click derisk Blink that sells part of the position to USDC. You sign in your own wallet; nothing moves without you. Armed auto derisk only runs inside limits you set, on devnet with play money for the demo.",
  },
  {
    title: "Publish",
    text: "Every verdict is published as a shareable note, so the dissent is on the record.",
  },
];

export function landingPage() {
  const body = `
<p class="kicker">An AI agent for Solana</p>
<h1 class="wordmark">Dissent<span class="dot">.</span></h1>
<p class="hero">Before you buy it, hear the case against it.</p>
<p class="lede">You say you are buying a token. Dissent builds the strongest bear case against it, with live numbers, then watches and acts.</p>
<div class="card">
<form id="mint-form" method="get" action="/investigate">
<label for="mint">Solana token mint</label>
<input id="mint" type="text" name="mint" placeholder="Paste a token mint, e.g. DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263" spellcheck="false" autocomplete="off" required>
<p class="status" id="status" hidden>Checking live CoinGecko data. This usually takes a few seconds.</p>
<p style="margin-top:14px"><button id="go" type="submit">Argue against it</button></p>
</form>
<p class="try">New here? <a href="#" id="try-bonk">Try it with BONK</a></p>
</div>
<div class="card"><h2>How it works</h2><p>Five steps, every time. No number without a source.</p><p><a class="btn" href="/how-it-works">See how it works</a></p></div>
<script>
(function(){
  var f=document.getElementById('mint-form');
  if(!f) return;
  f.addEventListener('submit',function(){
    var b=document.getElementById('go');
    b.disabled=true; b.textContent='Investigating…';
    var s=document.getElementById('status'); if(s) s.hidden=false;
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
<div class="chips"><span class="chip">Price &amp; liquidity</span><span class="chip">Holder concentration</span><span class="chip">Exit depth</span><span class="chip">30 day history</span><span class="chip">What it could not verify</span></div>
<p class="small muted">If a figure cannot be sourced, Dissent says so. It never becomes a risk, and it never becomes a recommendation.</p>
<p><a class="btn btn-red" href="/investigate?mint=DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263">Try it with BONK</a></p>`;
  return layout({ title: "How it works · Dissent", body });
}

function figureGrid(f) {
  const cells = [];
  cells.push(
    `<div class="fig wide"><p class="lbl">Price</p><p class="val break" data-figure="priceUsd">$${esc(String(f.priceUsd))}</p></div>`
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
  add("top10SharePct", "Top 10 holders", f.top10SharePct != null ? `${f.top10SharePct}%` : null);
  add("turnover24h", "Volume / liquidity", f.turnover24h != null ? `${Math.round(f.turnover24h * 100) / 100}×` : null);
  return `<div class="grid">${cells.join("")}</div>`;
}

function exitSection(f) {
  if (f.noExitRoute) {
    return `<div class="warncard"><h3>No way out right now: no route to sell</h3><p>Jupiter found no route to sell this token at any size. That is a verified fact, not a missing one.</p></div>`;
  }
  if (!f.exit?.length) return "";
  const round2 = (n) => Math.round(Number(n) * 100) / 100;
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
      return `<div class="exit"><div class="row"><span class="amt">Selling $${esc(String(e.sizeUsd))}</span><span class="amt">returns ${usd(e.receivedUsd)}</span></div><p class="sub">${esc(shortfall)}${impact ? ` · ${esc(impact)}` : ""}${e.route?.length ? ` · via ${esc(e.route.join(", "))}` : ""}</p></div>`;
    })
    .join("");
  return `<h2 class="section">What selling actually returns</h2>${rows}`;
}

export function verdictPage(v, { shareUrl, blink } = {}) {
  const f = v.figures || {};
  const checkedAt = v.calls?.length ? v.calls[v.calls.length - 1].at : null;
  const checkedLabel = checkedAt ? fmtTime(checkedAt) : null;
  let body = `<p class="back"><a href="/">← Dissent</a></p>
<p class="kicker">Dissent verdict</p>
<h1 class="wordmark" style="font-size:34px">${esc(f.name ?? v.mint)}${f.symbol ? ` <span class="muted" style="font-size:22px">(${esc(f.symbol)})</span>` : ""}</h1>
<p class="mono small muted break">Mint ${esc(v.mint)}</p>
${checkedLabel ? `<p class="small muted">Checked ${esc(checkedLabel)} · live CoinGecko data</p>` : ""}`;
  body += figureGrid(f);
  body += exitSection(f);
  if (v.risks?.length) {
    const risks = v.risks
      .map(
        (r) =>
          `<div class="risk"><h3>${esc(r.rank)}. ${esc(r.title)}</h3><ul>${(r.figures || [])
            .map((fig) => `<li>${esc(fig.label)}: <strong>${esc(fig.value)}</strong></li>`)
            .join("")}</ul></div>`
      )
      .join("");
    body += `<h2 class="section">The bear case: why you might be wrong</h2>${risks}`;
    body += `<div class="callout"><h3>The three facts that would prove you wrong</h3><ul>${v.risks
      .map((r) => `<li>${esc(r.title)}</li>`)
      .join("")}</ul></div>`;
  } else {
    body += `<div class="okcard"><h3>No sourced risk fired</h3><p>This token passes the checks Dissent can verify. That is not a buy recommendation, it is an absence of evidence against it.</p></div>`;
  }
  if (v.couldNotVerify?.length) {
    body += `<h2 class="section">What Dissent could not verify</h2><ul class="plain">${v.couldNotVerify
      .map((c) => `<li>${esc(c)}</li>`)
      .join("")}</ul>`;
  }
  if (blink) {
    body += `<div class="card"><h2>Act on it</h2><p>${esc(blink.description)}</p><p><a class="btn btn-red" href="${esc(blink.links.actions[0].href)}">${esc(blink.label)}</a></p><p class="small muted">Opens the Solana Action. You sign in your own wallet — nothing moves without you.</p></div>`;
  }
  if (shareUrl) {
    body += `<p class="small"><a href="${esc(shareUrl)}">Share this verdict</a></p>`;
  }
  if (v.calls?.length) {
    body += `<h2 class="section">Sources: ${v.calls.length} live calls</h2><p class="section-sub">Every figure above traces to one of these calls.</p><ol class="sources">${v.calls
      .map((c) => `<li class="break"><span class="mono">[${esc(c.id)}]</span> ${esc(c.endpoint)} <span class="muted">(${esc(fmtTime(c.at))})</span></li>`)
      .join("")}</ol>`;
  }
  return layout({ title: `${f.name ?? f.symbol ?? v.mint} verdict · Dissent`, body });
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

export function errorPage(code, heading, message) {
  const body = `<p class="back"><a href="/">← Dissent</a></p>
<p class="kicker">Error ${esc(String(code))}</p>
<h1 class="wordmark" style="font-size:34px">${esc(heading)}</h1>
<p class="lede">${esc(message)}</p>
<p><a class="btn" href="/">Back to Dissent</a></p>`;
  return layout({ title: `${code} · ${heading} · Dissent`, body });
}
