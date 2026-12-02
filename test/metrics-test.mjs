// Unit tests for the three independent metrics: Exit Health, Bear
// Strength and Data Confidence. Every figure has a null/missing case:
// missing data contributes nothing and never reads as zero risk.
// Run: node test/metrics-test.mjs
import { exitScore, bearStrength, dataConfidence, CONFIDENCE_SOURCES } from "../src/agent/dissent.js";

let pass = true;
const check = (name, cond) => {
  console.log(`${cond ? "ok" : "FAIL"} - ${name}`);
  if (!cond) pass = false;
};
const part = (parts, label) => parts.find((p) => p.label === label);

// 1. Exit Health: exit costs only.
{
  const clean = exitScore({ exit: [{ sizeUsd: 10000, shortfallPct: 0.1 }], turnover24h: 1, liquidityUsd: 5000000 });
  check("clean exit health is 100", clean.score === 100 && clean.parts.length === 0);
  check("clean label is Easy to leave", clean.label === "Easy to leave");
  const big = exitScore({ exit: [{ sizeUsd: 10000, shortfallPct: 10 }] });
  check("10% shortfall costs 40, capped", big.score === 60 && part(big.parts, "Exit cost")?.points === 40);
  const small = exitScore({ exit: [{ sizeUsd: 10000, shortfallPct: 2 }] });
  check("2% shortfall costs 8", small.score === 92 && part(small.parts, "Exit cost")?.points === 8);
  check("turnover 12 costs 15", exitScore({ turnover24h: 12 }).score === 85);
  check("turnover 7 costs 8", exitScore({ turnover24h: 7 }).score === 92);
  check("turnover 5 costs nothing", exitScore({ turnover24h: 5 }).score === 100);
  check("liquidity 5000 costs 20", exitScore({ liquidityUsd: 5000 }).score === 80);
  check("liquidity 50000 costs 10", exitScore({ liquidityUsd: 50000 }).score === 90);
  check("liquidity 10000 costs 10", exitScore({ liquidityUsd: 10000 }).score === 90);
  check("liquidity 100000 costs nothing", exitScore({ liquidityUsd: 100000 }).score === 100);
  check("null liquidity costs nothing", exitScore({ liquidityUsd: null }).score === 100);
  check("missing exit quote costs nothing", exitScore({ exit: [] }).score === 100);
  const noRoute = exitScore({ noExitRoute: true });
  check("no exit route is 0", noRoute.score === 0 && noRoute.label === "No way out");
  check("label 60 is Leaving costs a little", exitScore({ exit: [{ sizeUsd: 10000, shortfallPct: 10 }] }).label === "Leaving costs a little");
  check("label 52 is Leaving costs you", exitScore({ exit: [{ sizeUsd: 10000, shortfallPct: 10 }], turnover24h: 7 }).label === "Leaving costs you");
}

// 2. Bear Strength: the independent case against holding.
{
  const clean = bearStrength({ exit: [], turnover24h: 1, top10SharePct: 5, liquidityUsd: 5000000 });
  check("clean bear strength is 0", clean.score === 0 && clean.parts.length === 0);
  check("clean label is Almost no case against holding", clean.label === "Almost no case against holding");
  check("top 10 at 55 adds 15", bearStrength({ top10SharePct: 55 }).score === 15);
  check("top 10 at 35 adds 8", bearStrength({ top10SharePct: 35 }).score === 8);
  check("top 10 at 30 adds nothing", bearStrength({ top10SharePct: 30 }).score === 0);
  check("null top 10 adds nothing", bearStrength({ top10SharePct: null }).score === 0);
  const sec = { mintAuthoritySet: true, freezeAuthoritySet: true, risks: [{ name: "A", level: "danger" }, { name: "B", level: "danger" }, { name: "C", level: "danger" }] };
  const hostile = bearStrength({ security: sec });
  check("mint 15, freeze 10, danger capped at 2", hostile.score === 45);
  check("warn flags add nothing", bearStrength({ security: { risks: [{ name: "W", level: "warn" }] } }).score === 0);
  check("missing security adds nothing", bearStrength({ security: null }).score === 0);
  check("turnover 12 adds 15", bearStrength({ turnover24h: 12 }).score === 15);
  check("turnover 7 adds 8", bearStrength({ turnover24h: 7 }).score === 8);
  const everything = bearStrength({ top10SharePct: 60, security: sec, drawdown30dPct: 60, volatility30dPct: 10, turnover24h: 12 });
  check("everything at once is 93, capped at 100", everything.score === 93);
  check("93 is a Strong case against holding", everything.label === "Strong case against holding");
  check("60 is a Real case against holding", bearStrength({ top10SharePct: 55, security: { mintAuthoritySet: true, freezeAuthoritySet: true, risks: [{ name: "A", level: "danger" }, { name: "B", level: "danger" }] } }).label === "Real case against holding");
  check("40 is Some case against holding", bearStrength({ top10SharePct: 55, security: { mintAuthoritySet: true, freezeAuthoritySet: true } }).label === "Some case against holding");
  check("25 is a Weak case against holding", bearStrength({ top10SharePct: 55, security: { freezeAuthoritySet: true } }).label === "Weak case against holding");
  const noRoute = bearStrength({ noExitRoute: true });
  check("no exit route is 100", noRoute.score === 100 && noRoute.label === "No way out");
  // Independence: the two numbers do not add to 100.
  const f = { exit: [{ sizeUsd: 10000, shortfallPct: 10 }], top10SharePct: 60 };
  check("Exit Health and Bear Strength are independent", exitScore(f).score + bearStrength(f).score === 75);
}

// 3. Data Confidence: six weighted sources, missing named.
{
  const full = {
    priceUsd: 0.001,
    deepestPool: { address: "POOL", reserveUsd: 100000 },
    top10SharePct: 10,
    security: { scoreNormalised: 7 },
    history30d: [1, 2, 3],
    exit: [{ sizeUsd: 1000, receivedUsd: 999 }],
  };
  const c = dataConfidence(full);
  check("full evidence is 100", c.score === 100 && c.label === "Solid evidence" && c.missing.length === 0);
  check("weights add to 100", CONFIDENCE_SOURCES.reduce((s, x) => s + x.weight, 0) === 100);
  const partial = dataConfidence({ priceUsd: 0.001, exit: [{ sizeUsd: 1000, receivedUsd: 999 }] });
  check("token plus exit is 40", partial.score === 40 && partial.label === "Some evidence missing");
  check("missing names the four absent sources", partial.missing.join(", ") === "Pool figures, Holder figures, RugCheck report, 30 day history");
  const tokenOnly = dataConfidence({ priceUsd: 0.001 });
  check("token only is 20, Most evidence missing", tokenOnly.score === 20 && tokenOnly.label === "Most evidence missing");
  const empty = dataConfidence({});
  check("no figures is 0 with all six missing", empty.score === 0 && empty.missing.length === 6);
  check("null figures is 0", dataConfidence(null).score === 0);
  check("price 0 does not count as token figures", dataConfidence({ priceUsd: 0 }).score === 0);
  check("one close does not count as history", dataConfidence({ history30d: [1] }).score === 0);
  check("empty exit does not count as exit quotes", dataConfidence({ exit: [] }).score === 0);
  const seventy = dataConfidence({ priceUsd: 0.001, deepestPool: { address: "P" }, top10SharePct: 10, exit: [{ sizeUsd: 1000 }] });
  check("70 is Most evidence present", seventy.score === 70 && seventy.label === "Most evidence present");
  check("parts list the present sources with weights", JSON.stringify(c.parts.map((p) => [p.label, p.points])) === JSON.stringify(CONFIDENCE_SOURCES.map((s) => [s.label, s.weight])));
}

console.log(pass ? "METRICS TEST: PASS" : "METRICS TEST: FAIL");
process.exit(pass ? 0 : 1);
