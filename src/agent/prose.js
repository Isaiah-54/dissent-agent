// Model voice for the memo: Gemini rewrites the structured verdict's
// case against holding as one paragraph, in the memo voice. The model
// never adds a number: the prompt carries the live figures and forbids
// inventing any. The structured verdict always ships — if there is no
// key, or the call fails, this returns null and the handler keeps the
// structured caseAgainst. No key is ever logged or stored here; it comes
// from process.env.GEMINI_API_KEY (Vercel env var on the live site).
import { fetchWithRetry } from "../solana/http.js";

const DEFAULT_MODEL = "gemini-2.5-flash";
const MAX_CHARS = 1500;

// Plain sentences only: the site copy carries no hyphens or dashes, and
// the model is told so, but clean the result anyway so a stray dash in
// the reply never reaches the page.
function cleanProse(text) {
  let t = String(text ?? "").trim();
  t = t.replace(/[–—]/g, ", ");
  t = t.replace(/\s+-\s+/g, ", ");
  t = t.replace(/```/g, "");
  if (t.length > MAX_CHARS) {
    const cut = t.slice(0, MAX_CHARS);
    const lastStop = cut.lastIndexOf(". ");
    t = (lastStop > 200 ? cut.slice(0, lastStop + 1) : cut).trim();
  }
  return t;
}

// The prompt: the verdict's numbers, the bear strength and its parts,
// the risks, and the three kill facts. The facts are listed on the page
// separately, so the model writes the argument paragraph only.
export function buildPrompt(v) {
  const f = v.figures || {};
  const lines = [];
  lines.push(`Token: ${f.name ?? v.mint} (${f.symbol ?? ""}).`);
  lines.push(`Price: $${f.priceUsd}. Market cap: $${f.marketCapUsd}. Liquidity: $${f.liquidityUsd}. 24h volume: $${f.volume24hUsd}.`);
  if (f.top10SharePct != null) lines.push(`Top 10 holders own ${f.top10SharePct}% of supply.`);
  if (f.turnover24h != null) lines.push(`24h volume is ${Math.round(f.turnover24h * 100) / 100}x the liquidity backing it.`);
  if (f.change30dPct != null) lines.push(`Price is ${f.change30dPct}% over 30 days.`);
  if (f.drawdown30dPct != null) lines.push(`Largest fall from a peak in 30 days: ${f.drawdown30dPct}%.`);
  if (Array.isArray(f.exit) && f.exit.length) {
    for (const e of f.exit) {
      lines.push(`Selling $${e.sizeUsd} returns $${e.receivedUsd}, a shortfall of ${e.shortfallPct}%.`);
    }
  }
  if (f.noExitRoute) lines.push("Jupiter finds no route to sell this token at any size.");
  const bs = v.bearStrength;
  if (bs) lines.push(`Bear strength: ${bs.score} out of 100 (${bs.label}).`);
  if (Array.isArray(v.risks) && v.risks.length) {
    lines.push("Risks found:");
    for (const r of v.risks) lines.push(`- ${r.title}`);
  } else if (Array.isArray(v.bestCase) && v.bestCase.length) {
    lines.push("No risk fired. The strongest arguments the numbers support:");
    for (const b of v.bestCase) lines.push(`- ${b}`);
  }
  if (Array.isArray(v.facts) && v.facts.length) {
    lines.push("The three facts that would kill the bear case:");
    for (const fact of v.facts) lines.push(`- ${fact}`);
  }
  return [
    "You are Dissent, an agent that argues against holding a token. Write ONE paragraph, about 100 words, making the case against holding this token, using ONLY the numbers below. Never invent a figure, a percentage, a price or a holder. Never state a number that is not in the list. Write in plain sentences, no markdown, no headings, no bullet points, no hyphens or dashes. Do not repeat the three kill facts; they are listed separately.",
    "",
    ...lines,
  ].join("\n");
}

// Rewrite the verdict's case against holding. Returns { text, model } on
// success, null on any failure (no key, network error, bad response).
// fetchFn is injected by tests; by default the shared retry helper runs
// the real call.
export async function proseCaseAgainst(v, { fetchFn } = {}) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  const model = process.env.GEMINI_MODEL || DEFAULT_MODEL;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const body = { contents: [{ parts: [{ text: buildPrompt(v) }] }] };
  try {
    let data;
    if (fetchFn) {
      const res = await fetchFn(url, {
        method: "POST",
        headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res?.ok) return null;
      data = await res.json();
    } else {
      const { res, status } = await fetchWithRetry(
        url,
        {
          method: "POST",
          headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
        { attempts: 2 }
      );
      if (status !== 200) return null;
      data = await res.json();
    }
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    const cleaned = cleanProse(text);
    if (!cleaned) return null;
    return { text: cleaned, model };
  } catch {
    return null;
  }
}
