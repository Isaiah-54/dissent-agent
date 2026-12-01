// Live smoke test: prove the CoinGecko data path works end to end.
// Uses the public API (no key) — run: node test/client-live.mjs
import { createClient } from "../src/coingecko/client.js";
import { investigate } from "../src/agent/dissent.js";

const BONK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
const client = createClient();
console.log("base:", client.base, "| pro:", client.usingPro);

const snippet = (res) =>
  res?.ok ? JSON.stringify(res.data).slice(0, 400) : `FAIL ${res?.status} ${(res?.error || "").slice(0, 160)}`;

const tok = await client.token(BONK);
console.log("\ntoken:", tok.ok ? "OK" : "FAIL", snippet(tok));
const pools = await client.tokenPools(BONK);
console.log("\npools:", pools.ok ? "OK" : "FAIL", snippet(pools));
const price = await client.tokenPrice(BONK);
console.log("\nprice:", price.ok ? "OK" : "FAIL", snippet(price));
const holders = await client.topHolders(BONK);
console.log("\nholders:", holders.ok ? "OK" : "FAIL", snippet(holders));

console.log("\n--- investigate(BONK) ---");
const verdict = await investigate(client, BONK);
console.log(JSON.stringify(verdict, null, 2));
