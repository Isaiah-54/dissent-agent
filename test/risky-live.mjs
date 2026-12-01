// Live risk-path test: find a thin new token and prove the engine flags it.
// Picks the smallest-liquidity pool from GeckoTerminal's new pools, runs
// investigate() + renderVerdict() on it, and prints the result.
// Run: node test/risky-live.mjs
import { devClient } from "./dev-client.mjs";
import { investigate } from "../src/agent/dissent.js";
import { renderVerdict } from "../src/agent/verdict.js";

const pools = await devClient.newPools();
if (!pools.ok) {
  console.error("new pools failed:", pools.status, pools.error);
  process.exit(1);
}
const rows = (pools.data?.data ?? [])
  .filter((p) => p?.attributes && Number(p.attributes.reserve_in_usd) > 0)
  .sort((a, b) => Number(a.attributes.reserve_in_usd) - Number(b.attributes.reserve_in_usd));
// Thin but tradeable: smallest pool with $1k–$50k liquidity. Below $1k the
// token usually has no price yet and quotes fail; above $50k it is not thin.
const thin = rows.filter((p) => Number(p.attributes.reserve_in_usd) >= 1000 && Number(p.attributes.reserve_in_usd) <= 50000);
console.log(`new pools: ${rows.length}; thin ($1k–$50k) candidates: ${thin.length}`);
const pick = thin[0] ?? rows.find((p) => Number(p.attributes.reserve_in_usd) >= 1000);
const relId = pick?.relationships?.base_token?.data?.id ?? "";
// GeckoTerminal relationship ids look like "solana_<mint>".
const tokenMint = relId.replace(/^solana_/, "") || null;
console.log("pool:", pick?.attributes?.address, "| token mint:", tokenMint ?? "(not resolved)");
if (!tokenMint) {
  console.error("could not resolve token mint from pool relationships");
  process.exit(1);
}
const verdict = await investigate(devClient, tokenMint);
process.stdout.write(renderVerdict(verdict));
