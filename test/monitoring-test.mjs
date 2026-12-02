// Unit tests for the monitoring proof: missed-job recovery (old,
// missing and corrupt last-run stamps all run), one failing mint
// never blocks the rest or records a false snapshot, duplicate alerts
// and downgrades are not recorded twice, a degraded-data verdict is
// skipped entirely, and simulated runs are tagged on every event they
// record. Deterministic, no network: the mock client returns no price,
// so no Jupiter call ever happens. The watch list holds only test
// mints while the test runs, and the real watch list, last-run value
// and entries are restored afterwards.
// Run: node test/monitoring-test.mjs
import { rmSync, writeFileSync } from "node:fs";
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

const store = getStore();
if (store.backend !== "file") {
  console.log("MONITORING TEST: SKIP (not the file backend)");
  process.exit(0);
}

const call = { id: "mock", endpoint: "mock", url: "mock", at: new Date().toISOString() };
// Holder figures are present (top 10 own 10%, below every line), so
// Data Confidence clears 40 and the degraded-data guard lets the run
// record. A missing holder report would leave confidence at 30 and
// the run would skip the mint.
const holdersOk = {
  ok: true,
  data: { data: { attributes: { holders: Array.from({ length: 10 }, () => ({ percentage: 1 })) } } },
  call,
};
const scenario = { liquidity: 100000, volume: 200000 };
function mockClient() {
  return {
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
      data: { data: { attributes: { ohlcv_list: Array.from({ length: 30 }, (_, i) => [0, 0, 0, 0, 1 + i * 0.01]) } } },
      call,
    }),
  };
}
// Degraded mock: no pool, no holders, no history, no price. Data
// Confidence 0, so the guard must skip it.
const degradedClient = {
  token: async () => ({
    ok: true,
    data: {
      data: {
        attributes: {
          name: "Degraded Token",
          symbol: "DEG",
          price_usd: null,
          decimals: 9,
          market_cap_usd: null,
          fdv_usd: null,
          volume_usd: { h24: null },
          total_reserve_in_usd: null,
          total_supply: "1000000000",
        },
      },
    },
    call,
  }),
  tokenPools: async () => ({ ok: true, data: { data: [] }, call }),
  topHolders: async () => ({ ok: false, status: 404, call }),
  call: async () => ({ data: { solana: { usd: 200 } }, call }),
  poolOHLCV: async () => ({ ok: true, data: { data: { attributes: { ohlcv_list: [] } } }, call }),
};

const MINT = "TESTMON111111111111111111111111111111111111";
const BAD_MINT = "TESTMONBAD11111111111111111111111111111111";
const SIM_MINT = "TESTMONSIM11111111111111111111111111111111";
const prevList = await readWatchList(store);
const prevLastRun = await readLastRun(store);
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
  const client = mockClient();
  // Seed the main mint: bear strength 0, one snapshot.
  const verdictA = await investigate(client, MINT);
  check("seed verdict investigates ok", verdictA?.ok === true);
  check("seed verdict clears Data Confidence 40", (verdictA?.dataConfidence?.score ?? 0) >= 40);
  await watchVerdict(verdictA, store);
  await writeWatchList(store, [MINT]);

  // 1. Missed-job recovery: an old last-run stamp runs, a missing one
  // runs, and a corrupt one runs instead of throwing.
  await writeLastRun(store, new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString());
  const oldRun = await runWatch(client, store);
  check("old last run runs instead of throttling", oldRun.ran === true);
  rmSync("state/watch/watch--lastrun.json", { force: true });
  const missingRun = await runWatch(client, store);
  check("missing last run runs", missingRun.ran === true);
  writeFileSync("state/watch/watch--lastrun.json", JSON.stringify("not-a-date"));
  const corruptRun = await runWatch(client, store);
  check("corrupt last run runs instead of throwing", corruptRun.ran === true);

  // 2. One failing mint does not block the rest or record a false
  // snapshot. The bad mint returns a 404 token lookup.
  const badVerdict = await investigate(
    { ...mockClient(), token: async () => ({ ok: false, status: 404, call }) },
    BAD_MINT
  );
  check("bad mint investigation fails", badVerdict?.ok === false);
  await writeWatchEntry(store, {
    mint: BAD_MINT,
    name: "Bad Token",
    symbol: "BAD",
    figures: {},
    bearStrength: { score: 10, label: "Almost no case against holding", parts: [] },
    facts: [],
    updatedAt: new Date().toISOString(),
    history: [{ at: new Date().toISOString(), bearStrength: 10 }],
    alerts: [],
    downgrades: [],
  });
  await writeWatchList(store, [MINT, BAD_MINT]);
  const perMintClient = {
    token: async (mint) => (mint === BAD_MINT ? { ok: false, status: 404, call } : mockClient().token(mint)),
    tokenPools: mockClient().tokenPools,
    topHolders: mockClient().topHolders,
    call: mockClient().call,
    poolOHLCV: mockClient().poolOHLCV,
  };
  const beforeBad = await readWatchEntry(store, BAD_MINT);
  const perMint = await runWatch(perMintClient, store, { minIntervalMs: 0 });
  check("per-mint run checked the good mint only", perMint.checked === 1);
  check("bad mint is listed as skipped", perMint.skipped.some((s) => s.mint === BAD_MINT && s.reason === "investigation failed"));
  const afterBad = await readWatchEntry(store, BAD_MINT);
  check("bad mint recorded no false snapshot", afterBad?.history?.length === beforeBad?.history?.length);

  // 3. Duplicate-alert prevention: the latest stored alert is a
  // liquidity drop of 92%; the run fires the same trigger again with
  // the same current value, and it is not recorded twice.
  await writeWatchList(store, [MINT]);
  scenario.liquidity = 8000;
  scenario.volume = 90000;
  const dupEntry = await readWatchEntry(store, MINT);
  await writeWatchEntry(store, {
    ...dupEntry,
    history: [{ at: new Date().toISOString(), bearStrength: 0, liquidityUsd: 100000, volume24hUsd: 200000, top10SharePct: 10, exit10kShortfall: null }],
    alerts: [{ at: new Date().toISOString(), id: "liquidity_drop", label: "Liquidity draining", current: 92, threshold: "-20% vs previous", bearStrength: 15, action: "alert + Blink" }],
  });
  const dupRun = await runWatch(client, store, { minIntervalMs: 0 });
  check("duplicate alert is not returned again", !dupRun.alerts.some((a) => a.id === "liquidity_drop"));
  const dupAfter = await readWatchEntry(store, MINT);
  check("duplicate alert is not stored again", (dupAfter?.alerts || []).filter((a) => a.id === "liquidity_drop").length === 1);

  // 4. Duplicate-downgrade prevention: the stored downgrade is 15 to
  // 0; the run sees the same fall again and does not record it twice.
  scenario.liquidity = 1000000;
  scenario.volume = 200000;
  const downEntry = await readWatchEntry(store, MINT);
  await writeWatchEntry(store, {
    ...downEntry,
    bearStrength: { score: 15, label: "Almost no case against holding", parts: [] },
    history: [{ at: new Date().toISOString(), bearStrength: 15, liquidityUsd: 5000, volume24hUsd: 200000, top10SharePct: 10, exit10kShortfall: null }],
    alerts: [],
    downgrades: [{ at: new Date().toISOString(), from: 15, to: 0, drop: 15, fromLabel: "Almost no case against holding", toLabel: "Almost no case against holding" }],
  });
  const downRun = await runWatch(client, store, { minIntervalMs: 0 });
  check("downgrade run ran", downRun.ran === true);
  const downAfter = await readWatchEntry(store, MINT);
  check("duplicate downgrade is not recorded again", (downAfter?.downgrades || []).length === 1);

  // 5. Degraded-data guard: a verdict with Data Confidence 0 is not
  // recorded at all, and the mint is listed as skipped.
  const degVerdict = await investigate(degradedClient, MINT);
  check("degraded verdict has Data Confidence 0", degVerdict?.dataConfidence?.score === 0);
  const beforeDeg = await readWatchEntry(store, MINT);
  const degRun = await runWatch(degradedClient, store, { minIntervalMs: 0 });
  check("degraded mint is listed as skipped", degRun.skipped.some((s) => s.mint === MINT && s.reason.includes("data confidence")));
  check("degraded run checked nothing", degRun.checked === 0);
  const afterDeg = await readWatchEntry(store, MINT);
  check("degraded run recorded no snapshot", afterDeg?.history?.length === beforeDeg?.history?.length);

  // 6. Simulated runs tag every event they record, and the run
  // result says so. The bear case falls 15 to 0 in the simulated run,
  // so it records a tagged downgrade and a tagged bear move alert.
  const simVerdict = await investigate(client, SIM_MINT);
  await watchVerdict(simVerdict, store);
  await writeWatchList(store, [SIM_MINT]);
  const simEntry = await readWatchEntry(store, SIM_MINT);
  await writeWatchEntry(store, {
    ...simEntry,
    bearStrength: { score: 15, label: "Almost no case against holding", parts: [] },
    history: [{ at: new Date().toISOString(), bearStrength: 15, liquidityUsd: 5000, volume24hUsd: 200000, top10SharePct: 10, exit10kShortfall: null }],
  });
  const simRun = await runWatch(client, store, { minIntervalMs: 0, simulated: true });
  check("simulated run says so", simRun.simulated === true);
  check("simulated alerts are tagged", simRun.alerts.length > 0 && simRun.alerts.every((a) => a.simulated === true));
  const simAfter = await readWatchEntry(store, SIM_MINT);
  check("simulated snapshot is tagged", simAfter?.history?.[simAfter.history.length - 1]?.simulated === true);
  check("simulated downgrade is tagged", (simAfter?.downgrades || []).length === 1 && simAfter.downgrades[0].simulated === true);
  check("simulated alert is stored tagged", (simAfter?.alerts || []).length > 0 && simAfter.alerts.every((a) => a.simulated === true));
} finally {
  await writeWatchList(store, prevList);
  if (prevLastRun) await writeLastRun(store, prevLastRun);
  else rmSync("state/watch/watch--lastrun.json", { force: true });
  for (const m of [MINT, BAD_MINT, SIM_MINT]) rmSync(`state/watch/watch--${m}.json`, { force: true });
  for (const [m, e] of Object.entries(prevEntries)) await writeWatchEntry(store, e);
}

console.log(pass ? "MONITORING TEST: PASS" : "MONITORING TEST: FAIL");
process.exit(pass ? 0 : 1);
