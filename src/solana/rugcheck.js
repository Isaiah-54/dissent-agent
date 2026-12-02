// RugCheck security report — the one security source Dissent trusts.
//
// GET https://api.rugcheck.xyz/v1/tokens/{mint}/report is free and needs
// no key. It returns the mint and freeze authority state, a risk score
// and a named list of risks with levels, the total holder count and
// whether the token is flagged rugged. Dissent shows exactly what the
// report says and nothing it does not: a missing report lands in
// couldNotVerify and never becomes a risk, and a warn-level flag never
// moves the score on its own.
import { fetchWithRetry } from "./http.js";

const BASE = "https://api.rugcheck.xyz/v1/tokens";

// Parse a RugCheck report into the security figures Dissent shows.
// Pure, so the unit test feeds it a sample report with no network.
export function parseRugcheckReport(report) {
  if (!report || typeof report !== "object") return null;
  const risks = Array.isArray(report.risks)
    ? report.risks.map((r) => ({ name: r?.name ?? "Unnamed risk", level: r?.level ?? "unknown", description: r?.description ?? "" }))
    : [];
  return {
    scoreNormalised: Number.isFinite(Number(report.score_normalised)) ? Number(report.score_normalised) : null,
    mintAuthoritySet: report.mintAuthority != null,
    freezeAuthoritySet: report.freezeAuthority != null,
    risks,
    totalHolders: Number.isFinite(Number(report.totalHolders)) ? Number(report.totalHolders) : null,
    rugged: report.rugged === true,
    at: new Date().toISOString(),
  };
}

export async function fetchRugcheck(mint) {
  try {
    const { res, status } = await fetchWithRetry(`${BASE}/${mint}/report`, {}, { attempts: 2 });
    if (status !== 200) return { ok: false, status };
    const report = await res.json();
    const security = parseRugcheckReport(report);
    if (!security) return { ok: false, status };
    return { ok: true, security, call: { id: "rugcheck", endpoint: "/tokens/{mint}/report", url: `${BASE}/${mint}/report`, at: new Date().toISOString() } };
  } catch (e) {
    return { ok: false, status: 0, error: String(e?.message ?? e).slice(0, 200) };
  }
}
