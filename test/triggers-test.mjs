// Unit test for the watch triggers: synthetic previous + current verdicts.
// Run: node test/triggers-test.mjs
import { evaluateTriggers } from "../src/watch/triggers.js";

const prev = {
  figures: { liquidityUsd: 100000, volume24hUsd: 50000, exit: [{ sizeUsd: 10000, shortfallPct: 1.0 }] },
};
const now = {
  figures: { liquidityUsd: 70000, volume24hUsd: 20000, exit: [{ sizeUsd: 10000, shortfallPct: 4.5 }] },
};
const triggers = evaluateTriggers({ figures: now.figures }, prev);
console.log(JSON.stringify(triggers, null, 2));
const byId = Object.fromEntries(triggers.map((t) => [t.id, t]));
const pass =
  byId.liquidity_drop.fired === true &&
  byId.liquidity_drop.current === 30 &&
  byId.exit_worsened.fired === true &&
  byId.exit_worsened.current === 3.5 &&
  byId.volume_dryup.fired === true &&
  byId.volume_dryup.current === 60 &&
  byId.top_holder_sell.fired === false;
console.log(pass ? "TRIGGERS TEST: PASS" : "TRIGGERS TEST: FAIL");
process.exit(pass ? 0 : 1);
