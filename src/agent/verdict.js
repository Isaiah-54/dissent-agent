// Renders a structured verdict (from investigate()) as plain text.
// No model needed: every line comes from sourced figures. The LLM prose
// layer, when wired, only rewrites these lines — it never adds a number.
// Visible text carries no hyphens or dashes, matching the website copy.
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

export function renderVerdict(v) {
  if (!v?.ok) return `DISSENT: ${v?.mint ?? "?"}\nInvestigation failed: ${v?.error ?? "unknown"}\n`;
  const f = v.figures || {};
  const L = [];
  L.push(`DISSENT: ${f.name ?? v.mint} (${f.symbol ?? ""})`);
  L.push(
    `Price $${f.priceUsd} · Market cap ${usd(f.marketCapUsd)} · Liquidity ${usd(f.liquidityUsd)} · 24h volume ${usd(f.volume24hUsd)} · 30d ${changeWord(f.change30dPct)}`
  );
  L.push("");
  if (v.risks?.length) {
    L.push("THE BEAR CASE: why you might be wrong:");
    for (const r of v.risks) {
      L.push(`${r.rank}. ${r.title}`);
      for (const fig of r.figures) L.push(`   • ${fig.label}: ${fig.value}`);
    }
    L.push("");
    L.push("THE THREE FACTS THAT WOULD PROVE YOU WRONG:");
    for (const r of v.risks) L.push(`• ${r.title}`);
  } else {
    L.push("THE BEAR CASE: no sourced risk fired. This token passes the checks Dissent can verify. That is not a buy recommendation, it is an absence of evidence against it.");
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
