// Unit tests for Gap 2: the "Dissent was wrong" downgrade display.
// Pure detectDowngrade checks, a store round trip, a runWatch run where
// the bear strength falls 15 points (downgrade recorded, no duplicate
// on a flat re-check), and the render on the verdict page and the track
// record. The mock client returns no price, so no Jupiter call ever
// happens; the test is deterministic and touches no network except the
// RugCheck lookup inside investigate(), which fails safe for a fake mint.
// Restores the real watch list and last-run value afterwards.
// Run: node test/downgrade-test.mjs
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
import { runWatch, watchVerdict, detectDowngrade, DOWNGRADE_POINTS } from "../src/watch/run.js";
import { verdictPage, trackRecordPage } from "../src/web/pages.js";

let pass = true;
const check = (name, cond) => {
  console.log(`${cond ? "ok" : "FAIL"} - ${name}`);
  if (!cond) pass = false;
};

// 1. The pure function: a fall of 10 flags, 9 does not, a rise does
// not, a first snapshot does not, equal does not.
check("threshold is 10 points", DOWNGRADE_POINTS === 10);
check("fall of 10 flags", JSON.stringify(detectDowngrade(35, 25)) === JSON.stringify({ from: 35, to: 25, drop: 10 }));
check("fall of 9 does not flag", detectDowngrade(35, 26) === null);
check("rise does not flag", detectDowngrade(20, 30) === null);
check("first snapshot does not flag", detectDowngrade(null, 20) === null);
check("missing new score does not flag", detectDowngrade(20, undefined) === null);
check("equal does not flag", detectDowngrade(20, 20) === null);
check("fall of 40 flags with the drop", JSON.stringify(detectDowngrade(50, 10)) === JSON.stringify({ from: 50, to: 10, drop: 40 }));

// 2. Store round trip: a downgrade event survives a write and a read.
const store = getStore();
if (store.backend !== "file") {
  console.log("DOWNGRADE TEST: SKIP (not the file backend)");
  process.exit(0);
}
const MINT = "TESTDOWN11111111111111111111111111111111111";
const entryWithDowngrade = {
  mint: MINT,
  name: "Test Token",
  symbol: "TEST",
  bearStrength: { score: 0, label: "Easy to leave", parts: [] },
  facts: [],
  updatedAt: "2026-12-02T10:00:00.000Z",
  history: [
    { at: "2026-12-02T09:00:00.000Z", bearStrength: 35, liquidityUsd: 5000, volume24hUsd: 200000, top10SharePct: null, exit10kShortfall: null },
    { at: "2026-12-02T10:00:00.000Z", bearStrength: 0, liquidityUsd: 1000000, volume24hUsd: 200000, top10SharePct: null, exit10kShortfall: null },
  ],
  alerts: [],
  downgrades: [
    { at: "2026-12-02T10:00:00.000Z", from: 35, to: 0, drop: 35, fromLabel: "Leaving costs a little", toLabel: "Easy to leave" },
  ],
};
await writeWatchEntry(store, entryWithDowngrade);
const roundTrip = await readWatchEntry(store, MINT);
check("downgrade survives the store round trip", JSON.stringify(roundTrip?.downgrades) === JSON.stringify(entryWithDowngrade.downgrades));
// The round trip entry is deleted again, so the runWatch section below
// starts from a clean entry instead of the two snapshots above.
rmSync(`state/watch/watch--${MINT}.json`, { force: true });

// 3. Render: the verdict page watch section and the track record both
// say Dissent was wrong, with the numbers and the date.
const verdictFixture = {
  mint: MINT,
  ok: true,
  figures: {
    name: "Test Token",
    symbol: "TEST",
    priceUsd: 0.0001,
    marketCapUsd: 1000000,
    liquidityUsd: 1000000,
    volume24hUsd: 200000,
    top10SharePct: 10,
    turnover24h: 0.2,
    change30dPct: 5,
    drawdown30dPct: 2,
    volatility30dPct: 1,
    history30d: Array.from({ length: 30 }, (_, i) => 0.0001 + i * 0.0000001),
    exit: [{ sizeUsd: 1000, receivedUsd: 999, shortfallPct: 0.1, priceImpactPct: 0.1, route: ["jupiter"] }],
  },
  risks: [],
  facts: ["Jupiter stops finding a route to sell."],
  bestCase: [],
  caseAgainst: "Current data does not support a strong bear case.",
  couldNotVerify: [],
  calls: [],
  bearStrength: { score: 0, label: "Easy to leave", parts: [] },
};
const verdictHtml = verdictPage(verdictFixture, { watch: entryWithDowngrade });
check("verdict page says Dissent was wrong", verdictHtml.includes("Dissent was wrong about Test Token"));
check("verdict page shows the fall", verdictHtml.includes("Bear strength fell from 35 (Leaving costs a little) to 0 (Easy to leave)") && verdictHtml.includes("a fall of 35 points"));
check("verdict page shows the date", verdictHtml.includes("2 Dec 2026"));
const trackHtml = trackRecordPage([entryWithDowngrade], "2026-12-02T10:00:00.000Z");
check("track record says Dissent was wrong", trackHtml.includes("Dissent was wrong about Test Token"));
check("track record shows the fall", trackHtml.includes("a fall of 35 points"));
const cleanHtml = trackRecordPage([{ ...entryWithDowngrade, downgrades: [] }], "2026-12-02T10:00:00.000Z");
check("no downgrade means no admission", !cleanHtml.includes("Dissent was wrong"));

// 4. runWatch: bear strength 15 in scenario A, 0 in scenario B. The
// run records one downgrade and the bear strength move alert; a flat
// re-check records no second downgrade.
const call = { id: "mock", endpoint: "mock", url: "mock", at: new Date().toISOString() };
const scenario = { liquidity: 5000, volume: 200000 };
// Holder figures are present (top 10 own 10%, below every line), so
// Data Confidence clears 40 and the degraded-data guard lets the run
// record.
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
const prevEntries = {};
for (const m of prevList) {
  const e = await readWatchEntry(store, m);
  if (e) prevEntries[m] = e;
}
try {
  const verdictA = await investigate(mockClient, MINT);
  check("scenario A bear strength is 15", verdictA?.bearStrength?.score === 15);
  await watchVerdict(verdictA, store);
  await writeWatchList(store, [MINT, ...prevList.filter((m) => m !== MINT)]);
  scenario.liquidity = 1000000;
  const run = await runWatch(mockClient, store, { minIntervalMs: 0 });
  check("watch run ran", run.ran === true && run.checked >= 1);
  check("bear strength move alert still fires", run.alerts.some((a) => a.id === "bear_strength_moved"));
  const entryB = await readWatchEntry(store, MINT);
  check("entry has one downgrade", (entryB?.downgrades || []).length === 1);
  const d = (entryB?.downgrades || [])[0];
  check("downgrade is 15 to 0", d?.from === 15 && d?.to === 0 && d?.drop === 15);
  check("downgrade keeps the labels", d?.fromLabel === "Almost no case against holding" && d?.toLabel === "Almost no case against holding");
  check("downgrade has a timestamp", typeof d?.at === "string" && d.at.length > 10);
  check("history grew to two snapshots", (entryB?.history || []).length === 2);
  const flat = await runWatch(mockClient, store, { minIntervalMs: 0 });
  const entryC = await readWatchEntry(store, MINT);
  check("flat re-check adds no second downgrade", (entryC?.downgrades || []).length === 1);
  check("flat re-check ran", flat.ran === true);
  // A manual re-investigation (watchVerdict, as /investigate does) must
  // not erase the downgrade the watch run recorded.
  const verdictB = await investigate(mockClient, MINT);
  await watchVerdict(verdictB, store);
  const entryD = await readWatchEntry(store, MINT);
  check("manual re-investigation keeps the downgrade", (entryD?.downgrades || []).length === 1);
  check("downgrade still 15 to 0 after re-investigation", entryD?.downgrades?.[0]?.from === 15 && entryD?.downgrades?.[0]?.to === 0);
} finally {
  await writeWatchList(store, prevList);
  if (prevLastRun) await writeLastRun(store, prevLastRun);
  else rmSync("state/watch/watch--lastrun.json", { force: true });
  rmSync(`state/watch/watch--${MINT}.json`, { force: true });
  for (const [m, e] of Object.entries(prevEntries)) await writeWatchEntry(store, e);
}

console.log(pass ? "DOWNGRADE TEST: PASS" : "DOWNGRADE TEST: FAIL");
process.exit(pass ? 0 : 1);
