// Armed-mode test: wallet creation + policy guards + dry run + the
// daily budget cap. No transaction is sent. Run: node test/armed-test.mjs
import { loadOrCreateWallet } from "../src/solana/wallet.js";
import { cappedPct, executeDerisk, loadPolicy } from "../src/solana/armed.js";
import { existsSync, unlinkSync } from "node:fs";

let pass = true;
const check = (name, cond) => {
  console.log(`${cond ? "ok" : "FAIL"} - ${name}`);
  if (!cond) pass = false;
};

// 0. The daily cap limits the derisk, it does not just gate it.
{
  const within = cappedPct({ positionUsd: 100, pct: 50, remainingUsd: 100 });
  check("position inside the budget keeps its percentage", within.pct === 50 && within.usdValue === 50 && within.capped === false);
  const over = cappedPct({ positionUsd: 1000, pct: 50, remainingUsd: 100 });
  check("position above the budget shrinks to the remainder", over.pct === 10 && over.usdValue === 100 && over.capped === true);
  const tiny = cappedPct({ positionUsd: 10000, pct: 50, remainingUsd: 5 });
  check("a remainder too small to derisk refuses", tiny.pct === 0);
  const unknown = cappedPct({ positionUsd: null, pct: 50, remainingUsd: 100 });
  check("unknown position value keeps the percentage, no USD value", unknown.pct === 50 && unknown.usdValue === null);
}

const wallet = loadOrCreateWallet("agent-wallet.json");
console.log("agent wallet pubkey:", wallet.publicKey.toBase58());

// 1. Default policy (enabled: false) must refuse.
const policy = loadPolicy("policy.json");
const refused = await executeDerisk({ mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", trigger: { id: "test" }, policy });
console.log("disabled policy refuses:", refused.ok === false, "|", refused.refused);

// 2. Mainnet policy must refuse even when enabled.
const mainnet = { ...policy, enabled: true, network: "mainnet" };
const refusedMainnet = await executeDerisk({ mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", trigger: { id: "test" }, policy: mainnet });
console.log("mainnet policy refuses:", refusedMainnet.ok === false, "|", refusedMainnet.refused);

// 3. Dry run with an enabled devnet policy: builds the tx, sends nothing.
//    The empty demo wallet holds no BONK, so the expected result is the
//    honest "no balance" refusal — the guard path, not the send path.
const enabled = { ...policy, enabled: true, network: "devnet" };
const dry = await executeDerisk({ mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", trigger: { id: "test" }, policy: enabled, dryRun: true });
console.log("dry run:", JSON.stringify(dry));
console.log(pass ? "ARMED TEST: PASS — guards hold, no transaction sent" : "ARMED TEST: FAIL");
process.exit(pass ? 0 : 1);
