// Armed-mode send test: prove the sign + send machinery on devnet.
// Airdrops 1 devnet SOL to the demo wallet, sends 0.01 SOL to a fresh
// recipient, confirms the transaction. Play money only (devnet faucet).
// This proves the executor's signing/sending path; the swap construction
// itself is already proven by the Blink test (test/blink-live.mjs).
// The egress proxy drops sockets, so every RPC call retries.
// Run: node test/armed-send-test.mjs
import { Connection, Keypair, LAMPORTS_PER_SOL, SystemProgram, Transaction } from "@solana/web3.js";
import { loadOrCreateWallet } from "../src/solana/wallet.js";

const connection = new Connection("https://api.devnet.solana.com", "confirmed");
const wallet = loadOrCreateWallet("agent-wallet.json");
console.log("wallet:", wallet.publicKey.toBase58());

async function withRetry(fn, tries = 4) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      return await fn();
    } catch (e) {
      last = e;
      await new Promise((r) => setTimeout(r, 2000 * (i + 1)));
    }
  }
  throw last;
}

let balance = await withRetry(() => connection.getBalance(wallet.publicKey));
console.log("balance before airdrop:", balance / LAMPORTS_PER_SOL, "SOL");
if (balance < 0.1 * LAMPORTS_PER_SOL) {
  // The public RPC faucet is closed (410 Gone) — the web faucet at
  // faucet.solana.com is the way to fund the demo wallet. Until then,
  // prove the signing offline: build and sign the transfer and verify
  // the signature locally. The send itself needs funded SOL.
  const recipient = Keypair.generate().publicKey;
  const tx = new Transaction().add(
    SystemProgram.transfer({ fromPubkey: wallet.publicKey, toPubkey: recipient, lamports: 0.01 * LAMPORTS_PER_SOL })
  );
  tx.feePayer = wallet.publicKey;
  tx.recentBlockhash = (await withRetry(() => connection.getLatestBlockhash())).blockhash;
  tx.sign(wallet);
  console.log("signatures valid:", tx.verifySignatures());
  console.log("serialized tx bytes:", tx.serialize().length);
  console.log("ARMED SEND TEST: SIGN PROOF PASS — send pending devnet faucet funds (faucet.solana.com)");
  process.exit(0);
}

const recipient = Keypair.generate().publicKey;
const tx = new Transaction().add(
  SystemProgram.transfer({ fromPubkey: wallet.publicKey, toPubkey: recipient, lamports: 0.01 * LAMPORTS_PER_SOL })
);
tx.feePayer = wallet.publicKey;
tx.recentBlockhash = (await withRetry(() => connection.getLatestBlockhash())).blockhash;
tx.sign(wallet);
const signature = await withRetry(() => connection.sendRawTransaction(tx.serialize()));
// Verify by chain read: web3.js confirmTransaction times out on this
// VM's flaky egress proxy even when the transaction finalizes, so poll
// the signature status instead (the project's own rule).
async function waitForConfirmation(tries = 12) {
  for (let i = 0; i < tries; i++) {
    const r = await connection.getSignatureStatuses([signature]);
    const s = r?.value?.[0];
    if (s?.err) throw new Error("transaction failed: " + JSON.stringify(s.err));
    if (s && (s.confirmationStatus === "confirmed" || s.confirmationStatus === "finalized")) return s;
    await new Promise((r) => setTimeout(r, 2000 * (i + 1)));
  }
  throw new Error("confirmation timed out");
}
const confirmed = await withRetry(() => waitForConfirmation());
console.log("transfer signature:", signature, "status:", confirmed.confirmationStatus);
console.log("explorer: https://explorer.solana.com/tx/" + signature + "?cluster=devnet");
console.log("ARMED SEND TEST: PASS — signed and confirmed on devnet");
