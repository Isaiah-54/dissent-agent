// Jupiter quote — the honest exit price.
//
// A Jupiter quote is what you would actually get for selling a size right
// now, after slippage. That is the number the exit pillar of the bear case
// is built on. Free, no key. Devnet/mainnet are separate quote hosts;
// the demo uses mainnet quotes for real numbers and executes only on devnet.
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
  let lastErr = null;
  for (let i = 0; i < 3; i++) {
    try {
      res = await fetch(url, { headers: { accept: "application/json", connection: "close" } });
      lastErr = null;
      break;
    } catch (e) {
      lastErr = e;
      await new Promise((r) => setTimeout(r, 1000 * (i + 1)));
    }
  }
  if (lastErr) return { ok: false, status: 0, error: String(lastErr).slice(0, 200) };
  if (!res.ok) {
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
// nothing is executed here.
const SWAP_BASE = "https://lite-api.jup.ag/swap/v1/swap";

export async function buildSwapTx({ quoteResponse, userPublicKey }) {
  let res;
  let lastErr = null;
  for (let i = 0; i < 3; i++) {
    try {
      res = await fetch(SWAP_BASE, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json", connection: "close" },
        body: JSON.stringify({ quoteResponse, userPublicKey, wrapAndUnwrapSol: true }),
      });
      lastErr = null;
      break;
    } catch (e) {
      lastErr = e;
      await new Promise((r) => setTimeout(r, 1000 * (i + 1)));
    }
  }
  if (lastErr) return { ok: false, status: 0, error: String(lastErr).slice(0, 200) };
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    return { ok: false, status: res.status, error: text.slice(0, 300) };
  }
  const data = await res.json();
  return { ok: true, swapTransaction: data.swapTransaction, lastValidBlockHeight: data.lastValidBlockHeight };
}
