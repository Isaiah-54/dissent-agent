// Unit tests for Gap 1: price instability feeds the score.
// Pure bearStrength checks (thresholds, boundaries, null figures, the
// BONK live-data guard), plus an investigate() run with a mock client
// whose 30 day closes fall hard and swing daily, proving the risk
// fires, the facts carry the flip, and the memo says so.
// Run: node test/volatility-test.mjs
import { investigate, exitScore, bearStrength, bestCaseFor, caseAgainst, historyStats } from "../src/agent/dissent.js";

let pass = true;
const check = (name, cond) => {
  console.log(`${cond ? "ok" : "FAIL"} - ${name}`);
  if (!cond) pass = false;
};

const fig = (over = {}) => ({ liquidityUsd: 1000000, exit: [], ...over });
const part = (parts, label) => parts.find((p) => p.label === label);

// 1. Both legs fire at the top tier: instability adds to Bear Strength.
{
  const b = bearStrength(fig({ drawdown30dPct: 55, volatility30dPct: 10 }));
  check("drawdown 55 and vol 10 bear strength is 18", b.score === 18);
  check("drawdown part is 10", part(b.parts, "30 day drawdown")?.points === 10);
  check("swings part is 8", part(b.parts, "Daily price swings")?.points === 8);
}
// 2. Lower tiers.
{
  const b = bearStrength(fig({ drawdown30dPct: 35 }));
  check("drawdown 35 bear strength is 5", b.score === 5 && part(b.parts, "30 day drawdown")?.points === 5);
  const v = bearStrength(fig({ volatility30dPct: 6 }));
  check("vol 6 bear strength is 4", v.score === 4 && part(v.parts, "Daily price swings")?.points === 4);
}
// 3. Boundaries: the line itself does not add.
{
  check("drawdown exactly 50 is the lower tier", bearStrength(fig({ drawdown30dPct: 50 })).score === 5);
  check("drawdown exactly 30 adds nothing", bearStrength(fig({ drawdown30dPct: 30 })).score === 0);
  check("vol exactly 8 is the lower tier", bearStrength(fig({ volatility30dPct: 8 })).score === 4);
  check("vol exactly 5 adds nothing", bearStrength(fig({ volatility30dPct: 5 })).score === 0);
}
// 4. Below the lines, and missing figures, never move the score.
{
  const b = bearStrength(fig({ drawdown30dPct: 25, volatility30dPct: 4 }));
  check("drawdown 25 and vol 4 add nothing", b.score === 0 && b.parts.length === 0);
  const n = bearStrength(fig({ drawdown30dPct: null, volatility30dPct: undefined }));
  check("null history figures add nothing", n.score === 0 && n.parts.length === 0);
}
// 5. BONK live-data guard: the real BONK numbers (drawdown 7.63,
// daily swings 4.84, turnover 5.99, top 10 at 40.57%) must not pick up
// a new deduction, so the scores stay exactly where they were.
{
  const bonk = fig({
    liquidityUsd: 1427291,
    turnover24h: 5.99,
    top10SharePct: 40.57,
    drawdown30dPct: 7.63,
    volatility30dPct: 4.84,
    exit: [{ sizeUsd: 1000, receivedUsd: 1004.2, shortfallPct: -0.42 }],
  });
  const e = exitScore(bonk);
  check("BONK exit health is 92", e.score === 92);
  check("BONK bear strength still 16", bearStrength(bonk).score === 16);
  check("BONK has no instability parts", !part(bearStrength(bonk).parts, "30 day drawdown") && !part(bearStrength(bonk).parts, "Daily price swings"));
}
// 6. Near the lines, the best case names the instability.
{
  const best = bestCaseFor({ drawdown30dPct: 25, volatility30dPct: 4 });
  check("best case names the drawdown", best.some((b) => b.includes("fell 25% from its 30 day peak")));
  check("best case names the swings", best.some((b) => b.includes("moves 4% a day on average")));
}
// 7. The memo sentence for a fired instability risk.
{
  const risks = [{ id: "priceUnstable", title: "The price swings too much to trust the exit quote" }];
  const both = caseAgainst({ drawdown30dPct: 55, volatility30dPct: 9 }, risks);
  check("memo names both legs", both.includes("fell 55% from its 30 day peak") && both.includes("moves 9% a day on average"));
  const ddOnly = caseAgainst({ drawdown30dPct: 40 }, risks);
  check("memo names the drawdown alone", ddOnly.includes("fell 40% from its 30 day peak") && !ddOnly.includes("moves"));
}

// 8. investigate() with a mock client: closes that fall 80% from the
// peak while swinging double digits a day.
const VOLATILE_CLOSES = [100, 92, 104, 88, 98, 80, 92, 72, 84, 62, 74, 54, 66, 48, 58, 42, 52, 38, 46, 34, 42, 30, 38, 28, 34, 26, 30, 22, 26, 20];
const stats = historyStats(VOLATILE_CLOSES);
check("fixture drawdown above 50", stats.drawdown30dPct > 50);
check("fixture volatility above 8", stats.volatility30dPct > 8);
const call = { id: "mock", endpoint: "mock", url: "mock", at: new Date().toISOString() };
const mockClient = {
  token: async () => ({
    ok: true,
    data: {
      data: {
        attributes: {
          name: "Volatile Token",
          symbol: "VOL",
          price_usd: null,
          decimals: 9,
          market_cap_usd: null,
          fdv_usd: null,
          volume_usd: { h24: 200000 },
          total_reserve_in_usd: 1000000,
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
            reserve_in_usd: 1000000,
            volume_usd: { h24: 200000 },
            price_change_percentage: { h24: -2 },
          },
        },
      ],
    },
    call,
  }),
  topHolders: async () => ({ ok: false, status: 404, call }),
  call: async () => ({ data: { solana: { usd: 200 } }, call }),
  poolOHLCV: async () => ({
    ok: true,
    data: { data: { attributes: { ohlcv_list: VOLATILE_CLOSES.map((c) => [0, 0, 0, 0, c]) } } },
    call,
  }),
};
const verdict = await investigate(mockClient, "TESTVOL111111111111111111111111111111111111");
check("volatile token investigates ok", verdict?.ok === true);
const risk = (verdict?.risks || []).find((r) => r.id === "priceUnstable");
check("priceUnstable risk fires", !!risk);
check("risk title names the swings", risk?.title === "The price swings too much to trust the exit quote");
check("risk figures name both legs", (risk?.figures || []).length === 2);
check("facts carry the flip", (verdict?.facts || []).includes("The 30 day drawdown falls below 30% and daily price swings fall below 5%."));
check("bear strength is 18 after both deductions", verdict?.bearStrength?.score === 18);
check("memo names the fall", (verdict?.caseAgainst || "").includes("fell") && verdict.caseAgainst.includes("30 day peak"));

// 9. Mild closes: no risk, no deduction, no instability fact.
const mildClient = {
  ...mockClient,
  poolOHLCV: async () => ({
    ok: true,
    data: {
      data: {
        attributes: { ohlcv_list: Array.from({ length: 30 }, (_, i) => [0, 0, 0, 0, 1 + i * 0.01]) },
      },
    },
    call,
  }),
};
const mild = await investigate(mildClient, "TESTMILD11111111111111111111111111111111111");
check("mild token has no instability risk", !(mild?.risks || []).some((r) => r.id === "priceUnstable"));
check("mild token bear strength is 0", mild?.bearStrength?.score === 0);
check("mild token facts do not name instability", !(mild?.facts || []).some((f) => f.includes("drawdown falls below")));

// 10. The verdict page renders the instability risk and the score
// breakdown that names the deductions.
import { verdictPage } from "../src/web/pages.js";
{
  const page = verdictPage(
    {
      mint: "TESTVOL111111111111111111111111111111111111",
      ok: true,
      figures: {
        name: "Volatile Token",
        symbol: "VOL",
        priceUsd: 0.0001,
        marketCapUsd: 1000000,
        liquidityUsd: 1000000,
        volume24hUsd: 200000,
        top10SharePct: 10,
        turnover24h: 0.2,
        change30dPct: -60,
        drawdown30dPct: 80.77,
        volatility30dPct: 10.5,
        history30d: VOLATILE_CLOSES.map((c) => c / 1000000),
        exit: [{ sizeUsd: 1000, receivedUsd: 999, shortfallPct: 0.1, priceImpactPct: 0.1, route: ["jupiter"] }],
      },
      risks: [
        {
          id: "priceUnstable",
          rank: 1,
          title: "The price swings too much to trust the exit quote",
          flipsIf: "The 30 day drawdown falls below 30% and daily price swings fall below 5%.",
          figures: [
            { label: "30 day drawdown", value: "80.77%", source: "deepest pool" },
            { label: "daily price swings", value: "10.5%", source: "deepest pool" },
          ],
          confidence: "Medium",
          confidenceNote: "A figure here is pool level, not token level.",
        },
      ],
      facts: ["The 30 day drawdown falls below 30% and daily price swings fall below 5%."],
      bestCase: [],
      caseAgainst: "The price fell 80.77% from its 30 day peak and moves 10.5% a day on average. The exit quote is a snapshot that may not hold by the time you sell.",
      couldNotVerify: [],
      calls: [],
      bearStrength: { score: 18, label: "Almost no case against holding", parts: [{ label: "30 day drawdown", points: 10 }, { label: "Daily price swings", points: 8 }] },
    },
    {}
  );
  check("page shows the instability risk", page.includes("The price swings too much to trust the exit quote"));
  check("page shows the score deductions", page.includes("30 day drawdown 10") && page.includes("daily price swings 8"));
  check("page shows the flip", page.includes("The 30 day drawdown falls below 30%"));
  check("page has no hyphens in the new copy", !page.includes("30-day") && !page.includes("re-check"));
}

console.log(pass ? "VOLATILITY TEST: PASS" : "VOLATILITY TEST: FAIL");
process.exit(pass ? 0 : 1);
