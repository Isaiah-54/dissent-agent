// Live test: the Blink swap path end to end (quote -> swap transaction).
// Uses a dummy wallet (the system program address) — the transaction is
// built, never signed or sent. Run: node test/blink-live.mjs
import { sellQuote, buildSwapTx } from "../src/solana/jupiter.js";
import { buildActionGet, USDC_MAINNET } from "../src/solana/blink.js";

const BONK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
const DUMMY_WALLET = "11111111111111111111111111111111";

// 1. Action metadata shape (no network).
const action = buildActionGet({ mint: BONK, symbol: "BONK", pct: 50, baseUrl: "http://localhost:3000" });
console.log("action type:", action.type, "| label:", action.label, "| href:", action.links.actions[0].href);

// 2. Quote $1 of BONK -> USDC, then build the swap transaction.
const q = await sellQuote({ mint: BONK, decimals: 5, usdSize: 1, priceUsd: 0.00000218 });
console.log("quote ok:", q.ok, "| outAmount:", q.outAmount);
if (!q.ok) {
  console.error("quote failed:", q.error);
  process.exit(1);
}
// Re-quote against USDC (sellQuote quotes to WSOL; the swap needs a USDC quote).
const quoteUrl = new URL("https://lite-api.jup.ag/swap/v1/quote");
quoteUrl.searchParams.set("inputMint", BONK);
quoteUrl.searchParams.set("outputMint", USDC_MAINNET);
quoteUrl.searchParams.set("amount", String(Math.floor((1 / 0.00000218) * 10 ** 5)));
quoteUrl.searchParams.set("slippageBps", "50");
const quoteRes = await fetch(quoteUrl, { headers: { accept: "application/json", connection: "close" } });
const quote = await quoteRes.json();
console.log("usdc quote ok:", !quote.error, "| outAmount:", quote.outAmount);
if (quote.error) {
  console.error("usdc quote failed:", quote.error);
  process.exit(1);
}
const swap = await buildSwapTx({ quoteResponse: quote, userPublicKey: DUMMY_WALLET });
console.log("swap ok:", swap.ok, "| tx length:", swap.swapTransaction?.length ?? 0);
if (!swap.ok) {
  console.error("swap failed:", swap.error);
  process.exit(1);
}
console.log("BLINK TEST: PASS — swap transaction built, ready for the wallet to sign");
