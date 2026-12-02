// Renders a structured verdict (from investigate()) as plain text.
// No model needed: every line comes from sourced figures. The LLM prose
// layer, when wired, only rewrites these lines — it never adds a number.
// Visible text carries no hyphens or dashes, matching the website copy.
import { dataConfidence } from "./dissent.js";
const usd = (n) =>
  n === null || n === undefined || Number.isNaN(Number(n))
    ? "unknown"
    : `$${Math.round(Number(n)).toLocaleString("en-US")}`;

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

// Human change, no minus sign: "up 28%" / "down 28%" / "0%".
const changeWord = (n) => {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "?";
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

export function renderVerdict(v) {
  if (!v?.ok) return `DISSENT: ${v?.mint ?? "?"}\nInvestigation failed: ${v?.error ?? "unknown"}\n`;
  const f = v.figures || {};
  const L = [];
  L.push(`DISSENT: ${f.name ?? v.mint} (${f.symbol ?? ""})`);
  L.push(
    `Price $${f.priceUsd} · Market cap ${usd(f.marketCapUsd)} · Liquidity ${usd(f.liquidityUsd)} · 24h volume ${usd(f.volume24hUsd)} · 30d ${changeWord(f.change30dPct)}`
  );
  const bs = v.bearStrength ?? (v.exitScore ? { score: 100 - v.exitScore.score, label: v.exitScore.label, parts: v.exitScore.parts ?? [] } : null);
  if (bs) {
    const parts = bs.parts?.length
      ? ` (${bs.parts.map((p) => (p.points == null ? p.label.toLowerCase() : `${p.label.toLowerCase()} ${p.points}`)).join(", ")})`
      : " (no deductions)";
    L.push(`Bear strength ${bs.score}/100: ${bs.label}${parts}`);
  }
  if (v.exitScore) {
    const parts = v.exitScore.parts?.length
      ? ` (${v.exitScore.parts.map((p) => (p.points == null ? p.label.toLowerCase() : `${p.label.toLowerCase()} ${p.points}`)).join(", ")})`
      : " (no deductions)";
    L.push(`Exit health ${v.exitScore.score}/100: ${v.exitScore.label}${parts}`);
  }
  // Old saved verdicts have no stored confidence: compute it from the
  // stored figures, same formula, so the line reads the same.
  const dc = v.dataConfidence ?? (v.figures ? dataConfidence(v.figures) : null);
  if (dc) {
    const parts = dc.parts?.length
      ? ` (${dc.parts.map((p) => `${p.label.toLowerCase()} ${p.points}`).join(", ")})`
      : "";
    const missing = dc.missing?.length ? ` Missing: ${dc.missing.join(", ")}.` : "";
    L.push(`Data confidence ${dc.score}/100: ${dc.label}${parts}.${missing}`);
  }
  if (Array.isArray(f.history30d) && f.history30d.length >= 2) {
    const h = f.history30d.map(Number).filter(Number.isFinite);
    if (h.length >= 2) {
      L.push(`Price, last 30 days: low ${fmtPrice(Math.min(...h))}, high ${fmtPrice(Math.max(...h))}`);
    }
  }
  L.push("");
  if (v.risks?.length) {
    L.push("THE CASE AGAINST HOLDING:");
    if (v.caseAgainst) L.push(v.caseAgainst);
    L.push("");
    L.push("THE BEAR CASE: why you might be wrong:");
    for (const r of v.risks) {
      L.push(`${r.rank}. ${r.title}`);
      for (const fig of r.figures) L.push(`   • ${fig.label}: ${fig.value}`);
      if (r.flipsIf) L.push(`   • Flips if: ${r.flipsIf}`);
    }
    L.push("");
  } else if (v.bestCase?.length) {
    L.push("THE BEST CASE AGAINST IT: no risk fired, so this is the strongest argument the live numbers support:");
    for (const b of v.bestCase) L.push(`• ${b}`);
    L.push("");
  } else {
    L.push("THE BEAR CASE: current data does not support a strong bear case. That is not a buy recommendation, it is an absence of evidence against it.");
    L.push("");
  }
  if (v.facts?.length) {
    L.push("THE THREE FACTS THAT WOULD PROVE YOU WRONG:");
    for (const fact of v.facts) L.push(`• ${fact}`);
    L.push("");
  }
  L.push("");
  if (v.couldNotVerify?.length) {
    L.push("WHAT I COULD NOT VERIFY:");
    for (const c of v.couldNotVerify) L.push(`• ${c}`);
    L.push("");
  }
  L.push(`SOURCES: ${v.calls?.length ?? 0} live calls, every figure above traces to one:`);
  for (const c of v.calls ?? []) L.push(`• [${c.id}] ${c.endpoint} (${fmtTime(c.at)})`);
  return L.join("\n") + "\n";
}
