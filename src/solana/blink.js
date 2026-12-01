// Dissent Blink — the one-click derisk.
//
// A Solana Action (Blink) is a URL. GET returns the action metadata
// (title, description, button). POST receives the user's wallet account
// and returns a transaction for the wallet to sign. Nothing is executed
// here; the user signs in their own wallet.
//
// Devnet demo: derisk to devnet USDC (4zMMC9srt5Ri5X14GAgXhaHii3rWmRc1NWrM3JdH5).
// The Blink is the user's own wallet action, so it defaults to MAINNET
// USDC — the user signs a real derisk in their own wallet. The armed
// auto-derisk mode (agent executes, devnet, play money) is the separate
// path and passes USDC_DEVNET explicitly.
import { buildSwapTx } from "./jupiter.js";

export const USDC_DEVNET = "4zMMC9srt5Ri5X14GAgXhaHii3rWmRc1NWrM3JdH5";
export const USDC_MAINNET = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";

// Action metadata (GET). The wallet renders this as the Blink.
export function buildActionGet({ mint, symbol, pct = 50, baseUrl }) {
  const href = `${baseUrl}/api/actions/derisk?mint=${mint}&pct=${pct}`;
  return {
    type: "action",
    icon: `${baseUrl}/icon.png`,
    title: `Derisk ${symbol ?? mint.slice(0, 8)} — Dissent`,
    description: `Dissent flagged this token. Sell ${pct}% of your position to USDC in one click. You sign in your own wallet; nothing moves without you.`,
    label: `Derisk ${pct}% to USDC`,
    links: {
      actions: [{ type: "transaction", label: `Derisk ${pct}% to USDC`, href }],
    },
  };
}

async function rpcCall(rpcUrl, method, params) {
  const res = await fetch(rpcUrl, {
    method: "POST",
    headers: { "content-type": "application/json", connection: "close" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  if (!res.ok) throw new Error(`RPC ${res.status}`);
  const data = await res.json();
  if (data.error) throw new Error(data.error.message);
  return data.result;
}

// The user's balance of a mint (base units), summed across token accounts.
export async function getTokenBalance({ rpcUrl, owner, mint }) {
  const result = await rpcCall(rpcUrl, "getTokenAccountsByOwner", [
    owner,
    { mint },
    { encoding: "jsonParsed" },
  ]);
  let total = 0n;
  for (const acc of result?.value ?? []) {
    total += BigInt(acc?.account?.data?.parsed?.info?.tokenAmount?.amount ?? "0");
  }
  return total;
}

// Build the derisk transaction (POST handler). Returns { transaction, message }
// for the wallet, or { error }.
export async function buildDeriskTx({ mint, pct = 50, userPublicKey, rpcUrl, outputMint = USDC_MAINNET, priceUsd, decimals }) {
  if (!userPublicKey) return { error: "missing wallet account" };
  let balance;
  try {
    balance = await getTokenBalance({ rpcUrl, owner: userPublicKey, mint });
  } catch (e) {
    return { error: `could not read balance: ${String(e).slice(0, 120)}` };
  }
  if (balance === 0n) return { error: "no balance of this token in this wallet" };
  const sellAmount = (balance * BigInt(pct)) / 100n;
  if (sellAmount === 0n) return { error: "amount too small" };

  // Quote the exact amount, then build the swap transaction from it.
  const quoteUrl = new URL("https://lite-api.jup.ag/swap/v1/quote");
  quoteUrl.searchParams.set("inputMint", mint);
  quoteUrl.searchParams.set("outputMint", outputMint);
  quoteUrl.searchParams.set("amount", sellAmount.toString());
  quoteUrl.searchParams.set("slippageBps", "50");
  const quoteRes = await fetch(quoteUrl, { headers: { accept: "application/json", connection: "close" } });
  if (!quoteRes.ok) return { error: `quote failed: ${quoteRes.status}` };
  const quote = await quoteRes.json();
  if (quote.error) return { error: `quote failed: ${quote.error}` };

  const swap = await buildSwapTx({ quoteResponse: quote, userPublicKey });
  if (!swap.ok) return { error: `swap build failed: ${swap.error ?? swap.status}` };
  const usdValue = priceUsd ? (Number(sellAmount) / 10 ** decimals) * priceUsd : null;
  return {
    transaction: swap.swapTransaction,
    message: `Derisk ${pct}% of ${mint.slice(0, 8)} to USDC${usdValue ? ` (about $${usdValue.toFixed(2)})` : ""}. Dissent flagged this token — you sign, nothing moves without you.`,
  };
}
