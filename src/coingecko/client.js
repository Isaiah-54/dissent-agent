// Minimal CoinGecko client for Dissent.
//
// Every call returns its data plus a citation record (call id, endpoint,
// URL, timestamp) so the verdict can link every figure to the call behind
// it. No key is ever logged or printed.
//
// With COINGECKO_API_KEY set it uses the Pro API; without it, the public
// API (low rate limits — fine for development, not for the live demo).
// With COINGECKO_VIA_HELPER set to the path of the coingecko-call.py
// helper, calls go through the helper instead, which carries the vault
// credential (custom.coingecko) and always hits the Pro API. The key
// never enters this process's environment.
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const PRO_BASE = "https://pro-api.coingecko.com/api/v3";
const PUBLIC_BASE = "https://api.coingecko.com/api/v3";

export function createClient({ apiKey, viaHelper } = {}) {
  const key = apiKey || process.env.COINGECKO_API_KEY || "";
  const helper = viaHelper || process.env.COINGECKO_VIA_HELPER || "";
  const base = key || helper ? PRO_BASE : PUBLIC_BASE;
  let seq = 0;

  async function call(path, params = {}, attempt = 0) {
    const url = new URL(base + path);
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
    }
    const id = `c${++seq}`;
    const at = new Date().toISOString();
    const cite = { id, endpoint: path, url: url.toString(), at };
    if (helper) {
      const qs = new URLSearchParams();
      for (const [k, v] of Object.entries(params)) {
        if (v !== undefined && v !== null) qs.set(k, String(v));
      }
      const args = [helper, path];
      const q = qs.toString();
      if (q) args.push(q);
      try {
        const { stdout } = await execFileAsync("python3", args, {
          timeout: 60000,
          maxBuffer: 10 * 1024 * 1024,
        });
        return { ok: true, data: JSON.parse(stdout), call: cite };
      } catch (e) {
        return {
          ok: false,
          status: 0,
          error: String(e.stderr || e.message).slice(0, 300),
          call: cite,
        };
      }
    }
    const headers = { accept: "application/json", connection: "close" };
    if (key) headers["x-cg-pro-api-key"] = key;
    let res;
    let lastErr = null;
    for (let i = 0; i < 3; i++) {
      try {
        res = await fetch(url, { headers });
        lastErr = null;
        break;
      } catch (e) {
        // Egress proxy drops sockets intermittently; retry with backoff.
        lastErr = e;
        await new Promise((r) => setTimeout(r, 1000 * (i + 1)));
      }
    }
    if (lastErr) {
      return { ok: false, status: 0, error: String(lastErr).slice(0, 200), call: cite };
    }
    if (res.status === 429 && attempt < 2) {
      const wait = Number(res.headers.get("retry-after") || 30) * 1000;
      await new Promise((r) => setTimeout(r, wait));
      return call(path, params, attempt + 1);
    }
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      return { ok: false, status: res.status, error: text.slice(0, 300), call: cite };
    }
    const data = await res.json();
    return { ok: true, data, call: cite };
  }

  return {
    call,
    base,
    usingPro: Boolean(key || helper),
    // ---- Onchain (Solana) reads ----
    token: (mint) => call(`/onchain/networks/solana/tokens/${mint}`),
    tokenPools: (mint) => call(`/onchain/networks/solana/tokens/${mint}/pools`),
    pool: (address) => call(`/onchain/networks/solana/pools/${address}`),
    poolOHLCV: (address, timeframe = "day", opts = {}) =>
      call(`/onchain/networks/solana/pools/${address}/ohlcv/${timeframe}`, {
        aggregate: 1,
        limit: 30,
        currency: "usd",
        ...opts,
      }),
    tokenPrice: (mint) => call(`/onchain/simple/networks/solana/token_price/${mint}`),
    topHolders: (mint) => call(`/onchain/networks/solana/tokens/${mint}/top_holders`),
    searchPools: (q) => call(`/onchain/search/pools`, { query: q }),
    // Prices for many mints in one call, normalised to { [mint]: { usd } }.
    // Pro: /simple/token_price/solana (up to 100 addresses).
    tokenPrices: (mints) =>
      call(`/simple/token_price/solana`, {
        contract_addresses: mints.join(","),
        vs_currencies: "usd",
      }),
    // ---- Coin reads ----
    search: (q) => call(`/search`, { query: q }),
    coinMarkets: (ids) =>
      call(`/coins/markets`, { vs_currency: "usd", ids, price_change_percentage: "24h,7d,30d" }),
    coin: (id) =>
      call(`/coins/${id}`, {
        localization: "false",
        tickers: "false",
        community_data: "false",
        developer_data: "false",
      }),
  };
}
