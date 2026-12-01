// Dev-only live test: prove the engine math with real data while the
// CoinGecko Analyst key is pending.
//
// Finding (1 Dec 2026): CoinGecko's onchain endpoints return 401 without
// an API key, so the product path (Pro API + key) cannot be exercised yet.
// GeckoTerminal's public API serves the same underlying data keyless and
// with the same attribute shapes, so this dev client mirrors the
// CoinGecko client interface against api.geckoterminal.com. The product
// keeps the CoinGecko client; this file is dev-only and never ships.
//
// Run: node test/dev-live.mjs
import { investigate } from "../src/agent/dissent.js";

const GT = "https://api.geckoterminal.com/api/v2";
const BONK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";

async function gt(path) {
  let lastErr = null;
  for (let i = 0; i < 3; i++) {
    try {
      const res = await fetch(GT + path, { headers: { accept: "application/json", connection: "close" } });
      if (!res.ok) return { ok: false, status: res.status, error: (await res.text()).slice(0, 160) };
      return { ok: true, data: await res.json(), call: { id: "dev", endpoint: path, url: GT + path, at: new Date().toISOString() } };
    } catch (e) {
      lastErr = e;
      await new Promise((r) => setTimeout(r, 1000 * (i + 1)));
    }
  }
  return { ok: false, status: 0, error: String(lastErr).slice(0, 160) };
}

// Same interface as src/coingecko/client.js, pointed at GeckoTerminal.
const devClient = {
  base: GT,
  usingPro: false,
  call: async (path, params = {}) => {
    // GeckoTerminal has no /simple/price; answer it from the WSOL token.
    if (path === "/simple/price") {
      const w = await gt(`/networks/solana/tokens/So11111111111111111111111111111111111111112`);
      const p = Number(w?.data?.data?.attributes?.price_usd) || null;
      return { ok: Boolean(p), data: { solana: { usd: p } }, call: { id: "dev", endpoint: path, url: GT, at: new Date().toISOString() } };
    }
    const q = new URLSearchParams(params).toString();
    return gt(path + (q ? `?${q}` : ""));
  },
  token: (mint) => gt(`/networks/solana/tokens/${mint}`),
  tokenPools: (mint) => gt(`/networks/solana/tokens/${mint}/pools`),
  pool: (address) => gt(`/networks/solana/pools/${address}`),
  poolOHLCV: (address, timeframe = "day", opts = {}) =>
    gt(`/networks/solana/pools/${address}/ohlcv/${timeframe}?aggregate=1&limit=30&currency=usd`),
  tokenPrice: (mint) => gt(`/networks/solana/tokens/${mint}`),
  topHolders: async () => ({ ok: false, status: 404, error: "no top_holders on public GT" }),
};

const verdict = await investigate(devClient, BONK);
console.log(JSON.stringify(verdict, null, 2));
