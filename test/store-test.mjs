// Unit test for the persistent store (file backend): round trips, the
// watch-list cap, watch entries and the last-run stamp. Cleans up after
// itself: the real watch list and last-run value are restored.
// Run: node test/store-test.mjs
import { rmSync, existsSync } from "node:fs";
import {
  getStore,
  readLastRun,
  readWatchEntry,
  readWatchList,
  writeLastRun,
  writeWatchEntry,
  writeWatchList,
} from "../src/agent/store.js";

const store = getStore();
if (store.backend !== "file") {
  console.log("STORE TEST: SKIP (not the file backend)");
  process.exit(0);
}

const prevList = await readWatchList(store);
const prevLastRun = await readLastRun(store);
let pass = true;
const check = (name, cond) => {
  console.log(`${cond ? "ok" : "FAIL"} - ${name}`);
  if (!cond) pass = false;
};

try {
  // Missing key reads as null.
  check("missing key reads null", (await readWatchEntry(store, "TESTSTORE000")) === null);

  // Watch entry round trip.
  const entry = {
    mint: "TESTSTORE111",
    name: "Test Token",
    symbol: "TEST",
    figures: { liquidityUsd: 50000 },
    bearStrength: { score: 10, label: "Hard to leave" },
    facts: ["fact one"],
    updatedAt: "2026-12-02T00:00:00.000Z",
    history: [{ at: "2026-12-02T00:00:00.000Z", bearStrength: 10 }],
    alerts: [],
  };
  await writeWatchEntry(store, entry);
  const back = await readWatchEntry(store, "TESTSTORE111");
  check("entry round trip", back?.mint === "TESTSTORE111" && back?.bearStrength?.score === 10);

  // Watch list caps at 10, most recent first.
  const many = Array.from({ length: 12 }, (_, i) => `TESTSTORE${i}`);
  await writeWatchList(store, many);
  const capped = await readWatchList(store);
  check("list caps at 10", capped.length === 10 && capped[0] === "TESTSTORE0");

  // Last run round trip.
  await writeLastRun(store, "2026-12-02T08:00:00.000Z");
  check("last run round trip", (await readLastRun(store)) === "2026-12-02T08:00:00.000Z");
} finally {
  // Restore the real list and last-run value, then remove test files.
  await writeWatchList(store, prevList);
  if (prevLastRun) await writeLastRun(store, prevLastRun);
  else rmSync("state/watch/watch--lastrun.json", { force: true });
  rmSync("state/watch/watch--TESTSTORE111.json", { force: true });
  for (let i = 0; i < 12; i++) rmSync(`state/watch/watch--TESTSTORE${i}.json`, { force: true });
  // The list write above recreated watch--list.json; it holds the restored list.
  if (!existsSync("state/watch/watch--list.json") && prevList.length === 0) {
    // Empty restored list: leave the file; it reads back as [].
  }
}

console.log(pass ? "STORE TEST: PASS" : "STORE TEST: FAIL");
process.exit(pass ? 0 : 1);
