// Jupiter quote — the honest exit price.
//
// A Jupiter quote is what you would actually get for selling a size right
// now, after slippage. That is the number the exit pillar of the bear case
// is built on. Free, no key. Devnet/mainnet are separate quote hosts;
// the demo uses mainnet quotes for real numbers and executes only on devnet.
//
// All requests go through fetchWithRetry (network failures, 429 and 5xx
// retried with backoff). Errors are short factual strings, never raw
// internals — the engine surfaces them in "could not verify" lines and
// the Blink surfaces them to the user.
import { fetchWithRetry } from "./http.js";

const QUOTE_BASE = "https://lite-api.jup.ag/swap/v1/quote";
export const WSOL = "So11111111111111111111111111111111111111112";

export async function sellQuote({ mint, decimals, usdSize, priceUsd }) {
  if (!priceUsd || !decimals === undefined) return { ok: false, error: "missing price/decimals" };
  const tokens = usdSize / priceUsd;
  const amount = Math.floor(tokens * 10 ** decimals);
  if (amount <= 0) return { ok: false, error: "size too small" };
  const url = new URL(QUOTE_BASE);
  url.searchParams.set("inputMint", mint);
  url.searchParams.set("outputMint", WSOL);
  url.searchParams.set("amount", String(amount));
  url.searchParams.set("slippageBps", "50");
  let res;
  try {
    ({ res } = await fetchWithRetry(url, { headers: { accept: "application/json" } }, { attempts: 3, baseDelayMs: 1000 }));
  } catch (e) {
    return { ok: false, status: 0, error: "quote unavailable (network)" };
  }
  if (!res.ok) {
    if (res.status === 429) return { ok: false, status: 429, error: "quote unavailable (rate limited)" };
    const text = await res.text().catch(() => "");
    return { ok: false, status: res.status, error: text.slice(0, 200) };
  }
  const q = await res.json();
  const outUsd = Number(q.outAmount) / 10 ** 9; // WSOL has 9 decimals; quoted in SOL, priced below by caller
  return {
    ok: true,
    usdSize,
    outAmount: q.outAmount,
    priceImpactPct: Number(q.priceImpactPct),
    route: (q.routePlan || []).map((s) => s?.swapInfo?.label).filter(Boolean),
    quote: q, // raw quote response — the swap endpoint needs the whole object
    call: { id: "jupiter", endpoint: "jupiter/quote", url: url.toString(), at: new Date().toISOString() },
    outUsd, // SOL amount; caller converts with live SOL price
  };
}

// Build the swap transaction for a quote: POST the full quote response.
// Returns { ok, swapTransaction (base64), ... }. The wallet signs it;
// nothing is executed here. swapBase is overridable for tests.
const SWAP_BASE = "https://lite-api.jup.ag/swap/v1/swap";

export async function buildSwapTx({ quoteResponse, userPublicKey, swapBase = SWAP_BASE }) {
  let res;
  try {
    ({ res } = await fetchWithRetry(
      swapBase,
      {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ quoteResponse, userPublicKey, wrapAndUnwrapSol: true }),
      },
      { attempts: 3, baseDelayMs: 1000 }
    ));
  } catch (e) {
    return { ok: false, status: 0, error: "Jupiter did not answer. Please try again." };
  }
  if (!res.ok) {
    if (res.status === 429) {
      return { ok: false, status: 429, error: "Jupiter is busy right now (rate limited). Please try again." };
    }
    return { ok: false, status: res.status, error: `Swap build failed (${res.status}). Please try again.` };
  }
  const data = await res.json();
  return { ok: true, swapTransaction: data.swapTransaction, lastValidBlockHeight: data.lastValidBlockHeight };
}
