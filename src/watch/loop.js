// Watch loop — one poll cycle.
//   node src/watch/loop.js <token-mint> [--dev]
// Loads the previous snapshot for the mint, investigates fresh, evaluates
// triggers against it, prints the verdict and any fired triggers (the
// alert), and saves the new snapshot. The scheduler (cron, GitHub Actions
// or the 24/7 runner) calls this on a schedule; the loop itself is stateless
// apart from the snapshot file.
//
// --dev uses the GeckoTerminal dev client (src/coingecko/dev-client.mjs). The
// product path uses the CoinGecko client and needs COINGECKO_API_KEY.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { investigate } from "../agent/dissent.js";
import { evaluateTriggers } from "./triggers.js";
import { renderVerdict } from "../agent/verdict.js";

const mint = process.argv[2];
const dev = process.argv.includes("--dev");
if (!mint) {
  console.error("usage: node src/watch/loop.js <token-mint> [--dev]");
  process.exit(2);
}

let client;
if (dev) {
  ({ devClient: client } = await import("../coingecko/dev-client.mjs"));
} else {
  const { createClient } = await import("../coingecko/client.js");
  client = createClient();
}

mkdirSync("state", { recursive: true });
const stateFile = `state/${mint}.json`;
const prev = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, "utf8")) : {};

const verdict = await investigate(client, mint);
process.stdout.write(renderVerdict(verdict));
if (!verdict.ok) process.exit(1);

const triggers = evaluateTriggers(verdict, prev);
const fired = triggers.filter((t) => t.fired);
if (fired.length) {
  console.log("\nALERT — triggers fired:");
  for (const t of fired) console.log(`- ${t.label}: ${t.current} (threshold ${t.threshold}) → ${t.action}`);
} else {
  console.log("\nNo triggers fired. Watching.");
}
writeFileSync(
  stateFile,
  JSON.stringify({ mint, figures: verdict.figures, triggers, updatedAt: new Date().toISOString() }, null, 2)
);
console.log(`Snapshot saved: ${stateFile}`);
