// Unit test for the autonomous watch run: a verdict becomes a watch
// entry, a later run re-investigates with a mock client, fires alerts
// when the numbers move, and throttles a second immediate run. The mock
// client returns no price, so no Jupiter call ever happens; the test is
// fully deterministic and touches no network. Restores the real watch
// list and last-run value afterwards.
// Run: node test/watch-test.mjs
import { rmSync } from "node:fs";
import { investigate } from "../src/agent/dissent.js";
import {
  getStore,
  readLastRun,
  readWatchEntry,
  readWatchList,
  writeLastRun,
  writeWatchEntry,
  writeWatchList,
} from "../src/agent/store.js";
import { runWatch, watchVerdict } from "../src/watch/run.js";

const MINT = "TESTWATCH1111111111111111111111111111111111";
const store = getStore();
if (store.backend !== "file") {
  console.log("WATCH TEST: SKIP (not the file backend)");
  process.exit(0);
}

const call = { id: "mock", endpoint: "mock", url: "mock", at: new Date().toISOString() };
// Scenario A: healthy-ish. Scenario B: liquidity down 92%, volume down
// 55%, turnover 11.25, so the bear case strengthens to 15.
const scenario = { liquidity: 100000, volume: 200000 };
// Holder figures are present (top 10 own 10%, below every line), so
// Data Confidence clears 40 and the degraded-data guard lets the run
// record. A missing holder report would leave confidence at 30 and
// the run would skip the mint.
const holdersOk = {
  ok: true,
  data: { data: { attributes: { holders: Array.from({ length: 10 }, () => ({ percentage: 1 })) } } },
  call,
};
const mockClient = {
  token: async () => ({
    ok: true,
    data: {
      data: {
        attributes: {
          name: "Test Token",
          symbol: "TEST",
          price_usd: null,
          decimals: 9,
          market_cap_usd: null,
          fdv_usd: null,
          volume_usd: { h24: scenario.volume },
          total_reserve_in_usd: scenario.liquidity,
          total_supply: "1000000000",
        },
      },
    },
    call,
  }),
  tokenPools: async () => ({
    ok: true,
    data: {
      data: [
        {
          attributes: {
            address: "POOL1111111111111111111111111111111111111111",
            dex_id: "raydium",
            reserve_in_usd: scenario.liquidity,
            volume_usd: { h24: scenario.volume },
            price_change_percentage: { h24: -2 },
          },
        },
      ],
    },
    call,
  }),
  topHolders: async () => holdersOk,
  call: async () => ({ data: { solana: { usd: 200 } }, call }),
  poolOHLCV: async () => ({
    ok: true,
    data: {
      data: {
        attributes: {
          ohlcv_list: Array.from({ length: 30 }, (_, i) => [0, 0, 0, 0, 1 + i * 0.01]),
        },
      },
    },
    call,
  }),
};

const prevList = await readWatchList(store);
const prevLastRun = await readLastRun(store);
// The real watch list may already hold mints (from a local E2E run).
// The mock client investigates any mint, so the run may check those
// too. Snapshot their entries and restore them afterwards, so the test
// never pollutes real watch state.
const prevEntries = {};
for (const m of prevList) {
  const e = await readWatchEntry(store, m);
  if (e) prevEntries[m] = e;
}
let pass = true;
const check = (name, cond) => {
  console.log(`${cond ? "ok" : "FAIL"} - ${name}`);
  if (!cond) pass = false;
};

try {
  // 1. Investigate scenario A and watch it.
  const verdictA = await investigate(mockClient, MINT);
  check("scenario A investigates ok", verdictA?.ok === true);
  const w = await watchVerdict(verdictA, store);
  check("watchVerdict stores", w.ok === true);
  await writeWatchList(store, [MINT, ...prevList.filter((m) => m !== MINT)]);
  const entryA = await readWatchEntry(store, MINT);
  check("entry has one snapshot", entryA?.history?.length === 1);
  check("scenario A bear strength is 0", entryA?.bearStrength?.score === 0);

  // 2. Numbers move (scenario B) and the watch run fires alerts.
  scenario.liquidity = 8000;
  scenario.volume = 90000;
  const run = await runWatch(mockClient, store, { minIntervalMs: 0 });
  const ids = run.alerts.map((a) => a.id);
  check("watch run ran", run.ran === true && run.checked >= 1);
  check("liquidity drop fired", ids.includes("liquidity_drop"));
  check("volume dryup fired", ids.includes("volume_dryup"));
  check("bear strength move fired", ids.includes("bear_strength_moved"));
  const entryB = await readWatchEntry(store, MINT);
  check("history grew to two snapshots", entryB?.history?.length === 2);
  check("alerts stored on the entry", (entryB?.alerts || []).length === 3);
  check("bear strength is 15 now", entryB?.bearStrength?.score === 15);

  // 3. An immediate second run throttles instead of re-investigating.
  const again = await runWatch(mockClient, store);
  check("second run throttled", again.ran === false && again.throttled === true);
} finally {
  await writeWatchList(store, prevList);
  if (prevLastRun) await writeLastRun(store, prevLastRun);
  else rmSync("state/watch/watch--lastrun.json", { force: true });
  rmSync(`state/watch/watch--${MINT}.json`, { force: true });
  for (const [m, e] of Object.entries(prevEntries)) await writeWatchEntry(store, e);
}

console.log(pass ? "WATCH TEST: PASS" : "WATCH TEST: FAIL");
process.exit(pass ? 0 : 1);
