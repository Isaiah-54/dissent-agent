// Dissent CLI: node src/agent/run.js <token-mint>
// Loads .env if present, investigates with the CoinGecko client and prints
// the verdict. Exits non-zero when the investigation fails (e.g. no key:
// the onchain endpoints return 401 without one).
import { readFileSync, existsSync } from "node:fs";
import { createClient } from "../coingecko/client.js";
import { investigate } from "./dissent.js";
import { renderVerdict } from "./verdict.js";

if (existsSync(".env")) {
  for (const line of readFileSync(".env", "utf8").split("\n")) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
  }
}

const mint = process.argv[2];
if (!mint) {
  console.error("usage: node src/agent/run.js <token-mint>");
  process.exit(2);
}

const client = createClient();
if (!client.usingPro) {
  console.error("note: no COINGECKO_API_KEY — onchain endpoints will 401. Add the key to .env.");
}
const verdict = await investigate(client, mint);
process.stdout.write(renderVerdict(verdict));
process.exit(verdict.ok ? 0 : 1);
