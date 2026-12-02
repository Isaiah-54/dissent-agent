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
let pass =
  byId.liquidity_drop.fired === true &&
  byId.liquidity_drop.current === 30 &&
  byId.exit_worsened.fired === true &&
  byId.exit_worsened.current === 3.5 &&
  byId.volume_dryup.fired === true &&
  byId.volume_dryup.current === 60 &&
  byId.top_holder_sell.fired === false;

// Holder selling: top 10 share falls 5 points or more vs previous.
const holder = (prevTop10, nowTop10) =>
  evaluateTriggers(
    { figures: { top10SharePct: nowTop10 } },
    { figures: { top10SharePct: prevTop10 } }
  ).find((t) => t.id === "top_holder_sell");
const sell = holder(55, 48);
pass = pass && sell.fired === true && sell.current === 7;
const smallSell = holder(40, 36);
pass = pass && smallSell.fired === false && smallSell.current === 4;
const boundarySell = holder(50, 45);
pass = pass && boundarySell.fired === true && boundarySell.current === 5;
const rising = holder(30, 40);
pass = pass && rising.fired === false && rising.current === -10;
const missing = holder(undefined, 40);
pass = pass && missing.fired === false && missing.current === null;
console.log(pass ? "TRIGGERS TEST: PASS" : "TRIGGERS TEST: FAIL");
process.exit(pass ? 0 : 1);
