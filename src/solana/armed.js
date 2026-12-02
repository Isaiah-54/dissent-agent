// Armed auto-derisk — the agent executes the derisk itself.
//
// Hard guards, all enforced here and not in a prompt:
//   1. policy.enabled must be true (default false).
//   2. network must be "devnet" — mainnet is refused, always.
//   3. Per-trigger cap: at most maxDeriskPctPerTrigger % of the position.
//   4. Daily cap: at most maxUsdPerDay of derisks per day, across mints.
// Every execution is logged to state/armed-log.json with its trigger,
// amounts and signature. A dry run builds the transaction and stops
// before signing, so the path can be tested without moving anything.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { Connection, VersionedTransaction } from "@solana/web3.js";
import { buildDeriskTx, USDC_DEVNET } from "./blink.js";
import { loadOrCreateWallet } from "./wallet.js";

const DEVNET_RPC = "https://api.devnet.solana.com";

// Cap a derisk to the remaining daily budget. The daily cap is a
// limiter, not just a gate: if the position is bigger than the budget
// left, the percentage shrinks so the derisked value never exceeds
// what is left for the day. Returns the effective percentage and the
// USD value it derisks, or pct 0 when the remainder is too small to
// derisk at all. Pure, so the budget math is testable without a wallet.
export function cappedPct({ positionUsd, pct, remainingUsd }) {
  if (!Number.isFinite(positionUsd) || positionUsd <= 0) return { pct, usdValue: null, capped: false };
  const wanted = (positionUsd * pct) / 100;
  if (wanted <= remainingUsd) return { pct, usdValue: Math.round(wanted * 100) / 100, capped: false };
  const reduced = Math.floor((remainingUsd / positionUsd) * 100);
  if (reduced < 1) return { pct: 0, usdValue: 0, capped: true };
  return { pct: reduced, usdValue: remainingUsd, capped: true };
}

export function loadPolicy(path = "policy.json") {
  return JSON.parse(readFileSync(path, "utf8"));
}

function todaySpent(log) {
  const today = new Date().toISOString().slice(0, 10);
  return log.filter((e) => e.date === today).reduce((s, e) => s + (e.usdValue || 0), 0);
}

export async function executeDerisk({ mint, trigger, policy, keypairPath = "agent-wallet.json", dryRun = false, positionUsd = null }) {
  if (!policy.enabled) return { ok: false, refused: "policy.enabled is false — armed mode is off" };
  if (policy.network !== "devnet") return { ok: false, refused: `refused: network is ${policy.network}, armed mode only runs on devnet` };

  mkdirSync("state", { recursive: true });
  const logFile = "state/armed-log.json";
  const log = existsSync(logFile) ? JSON.parse(readFileSync(logFile, "utf8")) : [];
  const spent = todaySpent(log);
  const remaining = policy.maxUsdPerDay - spent;
  if (remaining <= 0) return { ok: false, refused: `daily cap reached: $${spent} of $${policy.maxUsdPerDay} already derisked today` };
  // When the caller knows the position value, the daily cap limits
  // this derisk to the budget left, shrinking the percentage instead
  // of letting one derisk spend past it. Without a position value the
  // gate above is all that applies, and the log records no USD value.
  const cap = cappedPct({ positionUsd, pct: policy.maxDeriskPctPerTrigger, remainingUsd: remaining });
  if (cap.pct < 1) return { ok: false, refused: `daily cap almost reached: only $${remaining} of $${policy.maxUsdPerDay} left today` };

  const wallet = loadOrCreateWallet(keypairPath);
  const pubkey = wallet.publicKey.toBase58();

  const built = await buildDeriskTx({
    mint,
    pct: cap.pct,
    userPublicKey: pubkey,
    rpcUrl: DEVNET_RPC,
    outputMint: USDC_DEVNET,
  });
  if (built.error) return { ok: false, refused: `could not build derisk: ${built.error}` };

  const usdValue = cap.usdValue;
  if (dryRun) {
    return { ok: true, dryRun: true, pubkey, transactionLength: built.transaction.length, message: built.message, pct: cap.pct, usdValue, capped: cap.capped };
  }

  const connection = new Connection(DEVNET_RPC, "confirmed");
  const tx = VersionedTransaction.deserialize(Buffer.from(built.transaction, "base64"));
  tx.sign([wallet]);
  const signature = await connection.sendRawTransaction(tx.serialize());
  log.push({
    date: new Date().toISOString().slice(0, 10),
    at: new Date().toISOString(),
    mint,
    trigger: trigger?.id ?? "manual",
    pct: cap.pct,
    usdValue,
    signature,
  });
  writeFileSync(logFile, JSON.stringify(log, null, 2));
  return { ok: true, signature, pubkey, message: built.message };
}
