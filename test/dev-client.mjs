// Re-export shim — the dev client moved to src/coingecko/dev-client.mjs
// (shipped code must never import from test/). Tests keep importing it here.
export { devClient, BONK } from "../src/coingecko/dev-client.mjs";
