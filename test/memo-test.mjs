// Unit tests for the adversarial memo: the best available bear case
// (bestCaseFor) and the one paragraph argument (caseAgainst). No network:
// fixtures are hand computed from the three-metric formulas.
// Run: node --test test/memo-test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { bestCaseFor, caseAgainst, exitScore, bearStrength, historyStats, investigate } from "../src/agent/dissent.js";

// BONK-like clean pass: no risk fires, but the numbers still argue.
const bonkLike = {
  exit: [{ sizeUsd: 10000, shortfallPct: 0.5, receivedUsd: 9950 }],
  turnover24h: 0.64,
  top10SharePct: 40.57,
  liquidityUsd: 1390000,
  marketCapUsd: 190000000,
  change30dPct: 27.9,
};

// A genuinely clean token: dispersed, deep, flat.
const clean = {
  exit: [{ sizeUsd: 10000, shortfallPct: 0.1, receivedUsd: 9990 }],
  turnover24h: 2,
  top10SharePct: 5,
  liquidityUsd: 5000000,
  marketCapUsd: 50000000,
  change30dPct: 2,
};

test("exitScore is exit only: BONK-like figures score 98, Easy to leave", () => {
  const s = exitScore(bonkLike);
  assert.equal(s.score, 98);
  assert.equal(s.label, "Easy to leave");
});

test("bestCaseFor finds the nearest to the line facts on a clean pass", () => {
  const best = bestCaseFor(bonkLike);
  assert.equal(best.length, 2);
  assert.ok(best[0].includes("40.57%"), best[0]);
  assert.ok(best[1].includes("up 27.9%"), best[1]);
});

test("bestCaseFor is empty when nothing is near a line", () => {
  assert.deepEqual(bestCaseFor(clean), []);
});

test("bestCaseFor returns at most three lines", () => {
  const crowded = {
    exit: [{ sizeUsd: 10000, shortfallPct: 4, receivedUsd: 9600 }],
    turnover24h: 8,
    top10SharePct: 45,
    liquidityUsd: 50000,
    marketCapUsd: 10000000,
    change30dPct: 40,
  };
  const best = bestCaseFor(crowded);
  assert.equal(best.length, 3);
  assert.ok(best[0].includes("45%"), best[0]);
});

test("caseAgainst writes the top risk as a sentence", () => {
  const top10 = caseAgainst(
    { top10SharePct: 57.92 },
    [{ id: "top10", title: "A few wallets own most of it" }]
  );
  assert.ok(top10.includes("57.92%"), top10);
  const noRoute = caseAgainst({}, [{ id: "noExitRoute", title: "No way out" }]);
  assert.ok(noRoute.includes("no route to sell"), noRoute);
  const shortfall = caseAgainst(
    { exit: [{ sizeUsd: 10000, shortfallPct: 8, receivedUsd: 9200 }] },
    [{ id: "exitShortfall", title: "You cannot get out at the price you see" }]
  );
  assert.ok(shortfall.includes("8%"), shortfall);
  const turnover = caseAgainst(
    { turnover24h: 12.4 },
    [{ id: "turnover", title: "Volume is far above the liquidity backing it" }]
  );
  assert.ok(turnover.includes("12.4x"), turnover);
});

test("caseAgainst falls back to the best case, then to the honest line", () => {
  const fromBest = caseAgainst(bonkLike, []);
  assert.ok(fromBest.includes("40.57%"), fromBest);
  assert.equal(caseAgainst(clean, []), "Current data does not support a strong bear case.");
});

test("exitScore lists the deductions that built it", () => {
  const s = exitScore(bonkLike);
  assert.deepEqual(
    s.parts.map((p) => [p.label, p.points]),
    [["Exit cost", 2]]
  );
  const noRoute = exitScore({ noExitRoute: true });
  assert.equal(noRoute.score, 0);
  assert.deepEqual(noRoute.parts, [{ label: "No route to sell", points: null }]);
});

test("bearStrength is an independent case against holding, not 100 minus Exit Health", () => {
  const b = bearStrength(bonkLike);
  assert.equal(b.score, 8);
  assert.equal(b.label, "Almost no case against holding");
  assert.deepEqual(
    b.parts.map((p) => [p.label, p.points]),
    [["Concentration", 8]]
  );
  // The two numbers are independent: Exit Health 98 and Bear Strength 8
  // add to 106, not 100. A token can be easy to leave and still have a
  // case against it.
  assert.equal(b.score + exitScore(bonkLike).score, 106);
  const worst = bearStrength({ noExitRoute: true });
  assert.equal(worst.score, 100);
  assert.equal(worst.label, "No way out");
  const cleanBear = bearStrength(clean);
  assert.equal(cleanBear.score, 0);
  assert.deepEqual(cleanBear.parts, []);
});

test("historyStats computes change, drawdown and daily volatility from closes", () => {
  const s1 = historyStats([100, 110, 99]);
  assert.equal(s1.change30dPct, -1);
  assert.equal(s1.drawdown30dPct, 10);
  assert.equal(s1.volatility30dPct, 10);
  const s2 = historyStats([100, 105, 110]);
  assert.equal(s2.change30dPct, 10);
  assert.equal(s2.drawdown30dPct, 0);
  assert.equal(s2.volatility30dPct, 0.12);
  assert.deepEqual(historyStats([100]), { change30dPct: null, drawdown30dPct: null, volatility30dPct: null });
});

test("investigate fetches token, pools and holders in parallel", async () => {
  // All three independent calls are invoked before any of them resolves.
  // Sequential code would invoke only the first before the first await.
  const invoked = [];
  const deferred = () => {
    let res;
    const p = new Promise((r) => (res = r));
    return { p, res };
  };
  const tokD = deferred();
  const poolD = deferred();
  const holdD = deferred();
  const callObj = { id: "x", endpoint: "x", url: "x", at: new Date().toISOString() };
  const mock = {
    token: () => {
      invoked.push("token");
      return tokD.p;
    },
    tokenPools: () => {
      invoked.push("pools");
      return poolD.p;
    },
    topHolders: () => {
      invoked.push("holders");
      return holdD.p;
    },
    call: async () => ({ ok: false, status: 404, data: null, call: callObj }),
    poolOHLCV: async () => ({ ok: false, status: 404, data: null, call: callObj }),
  };
  const p = investigate(mock, "MockMint1111111111111111111111111111111111");
  assert.deepEqual(invoked, ["token", "pools", "holders"]);
  tokD.res({
    ok: true,
    status: 200,
    data: { data: { attributes: { name: "Mock", symbol: "MOCK", price_usd: null, decimals: 6, total_supply: "1000000" } } },
    call: callObj,
  });
  poolD.res({ ok: true, status: 200, data: { data: [] }, call: callObj });
  holdD.res({ ok: true, status: 200, data: { data: { attributes: { holders: [] } } }, call: callObj });
  const v = await p;
  assert.equal(v.ok, true);
  assert.equal(v.figures.name, "Mock");
  assert.equal(v.bearStrength.score, 0);
});
