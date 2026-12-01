// Agent demo wallet (devnet, play money only).
// The keypair lives in agent-wallet.json (chmod 600, gitignored, never
// committed). This file only creates/loads it and prints the public key
// so it can be funded from the devnet faucet.
import { Keypair } from "@solana/web3.js";
import { readFileSync, writeFileSync, existsSync, chmodSync } from "node:fs";

export function loadOrCreateWallet(path = "agent-wallet.json") {
  if (existsSync(path)) {
    const secret = JSON.parse(readFileSync(path, "utf8"));
    return Keypair.fromSecretKey(Uint8Array.from(secret));
  }
  const kp = Keypair.generate();
  writeFileSync(path, JSON.stringify(Array.from(kp.secretKey)));
  chmodSync(path, 0o600);
  return kp;
}
