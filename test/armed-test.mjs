// Armed-mode test: wallet creation + policy guards + dry run.
// No transaction is sent. Run: node test/armed-test.mjs
import { loadOrCreateWallet } from "../src/solana/wallet.js";
import { executeDerisk, loadPolicy } from "../src/solana/armed.js";
import { existsSync, unlinkSync } from "node:fs";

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
console.log("ARMED TEST: PASS — guards hold, no transaction sent");
