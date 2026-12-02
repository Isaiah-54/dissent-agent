// Portfolio Dissent: paste a Solana wallet address, read-only, and Dissent
// investigates every significant holding, then ranks the portfolio by bear
// strength — the strongest case against holding is the hardest to leave.
// No wallet connection, no signing; the address is public and the reads
// are public chain data (Solana RPC token accounts) plus CoinGecko prices.
import { investigate } from "./dissent.js";
import { tokenAccountsByOwner } from "../solana/rpc.js";

const DEFAULT_MAX_HOLDINGS = 6; // investigated in parallel; the rest list only
const MIN_VALUE_USD = 1; // dust filter: holdings below $1 are not ranked
const PRICE_CHUNK = 30; // GeckoTerminal multi caps at 30; Pro allows 100

// All holdings worth $1 or more, sorted by USD value, highest first.
// Returns [{ mint, decimals, uiAmount, priceUsd, valueUsd }].
export async function fetchHoldings(client, address) {
  const accounts = await tokenAccountsByOwner(address);
  const prices = {};
  for (let i = 0; i < accounts.length; i += PRICE_CHUNK) {
    const chunk = accounts.slice(i, i + PRICE_CHUNK).map((a) => a.mint);
    const r = await client.tokenPrices(chunk);
    const map = r?.ok ? r.data ?? {} : {};
    for (const [mint, v] of Object.entries(map)) {
      const p = Number(v?.usd);
      if (Number.isFinite(p)) prices[mint] = p;
    }
  }
  return accounts
    .map((a) => {
      const priceUsd = prices[a.mint] ?? null;
      const valueUsd = priceUsd === null ? null : a.uiAmount * priceUsd;
      return { ...a, priceUsd, valueUsd };
    })
    .filter((h) => h.valueUsd !== null && h.valueUsd >= MIN_VALUE_USD)
    .sort((a, b) => b.valueUsd - a.valueUsd);
}

// Investigate the top holdings in parallel and rank them by bear strength,
// strongest first. A holding whose investigation failed sorts last, with the
// error kept on the record. Returns { address, holdings, investigated,
// rest, totalValueUsd }.
export async function investigatePortfolio(
  client,
  address,
  { maxHoldings = DEFAULT_MAX_HOLDINGS } = {}
) {
  const holdings = await fetchHoldings(client, address);
  const top = holdings.slice(0, maxHoldings);
  const rest = holdings.slice(maxHoldings);
  const investigated = await Promise.all(
    top.map(async (h) => {
      try {
        const v = await investigate(client, h.mint);
        return { ...h, verdict: v };
      } catch (e) {
        return {
          ...h,
          verdict: { ok: false, error: String(e?.message ?? e).slice(0, 200) },
        };
      }
    })
  );
  investigated.sort((a, b) => {
    const sa = a.verdict?.bearStrength?.score ?? -1;
    const sb = b.verdict?.bearStrength?.score ?? -1;
    return sb - sa;
  });
  return {
    address,
    holdings,
    investigated,
    rest,
    totalValueUsd: holdings.reduce((s, h) => s + (h.valueUsd ?? 0), 0),
  };
}
