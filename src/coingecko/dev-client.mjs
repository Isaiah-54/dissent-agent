// Dev-only CoinGecko-shaped client against GeckoTerminal's public API.
// Same data, same attribute shapes as the CoinGecko onchain endpoints.
// Dev-only: the product path uses src/coingecko/client.js (Pro API + key).
// Lives in src/ (not test/) so the Vercel bundle includes it — shipped
// code must never import from test/.
const GT = "https://api.geckoterminal.com/api/v2";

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

export const devClient = {
  base: GT,
  usingPro: false,
  call: async (path, params = {}) => {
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
  newPools: () => gt(`/networks/solana/new_pools`),
  searchPools: (q) => gt(`/search/pools?query=${encodeURIComponent(q)}`),
  // Prices for many mints in one call, normalised to the Pro shape
  // { [mint]: { usd } }. GT multi caps at 30 addresses; the caller chunks.
  tokenPrices: async (mints) => {
    const r = await gt(`/networks/solana/tokens/multi/${mints.join(",")}`);
    if (!r?.ok) return r;
    const map = {};
    for (const t of r.data?.data ?? []) {
      const mint = String(t?.id ?? "").replace(/^solana_/, "");
      const price = Number(t?.attributes?.price_usd);
      if (mint && Number.isFinite(price)) map[mint] = { usd: price };
    }
    return { ok: true, data: map, call: r.call };
  },
};

export const BONK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
