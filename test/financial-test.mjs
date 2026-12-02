// Independent tests for the financial calculations: exit figures from
// Jupiter quotes, liquidity and the pool fallback, holder concentration
// in both response shapes, volume to liquidity, drawdown and daily
// volatility. No network: buildExitFigures is pure, and investigate
// runs use a mock client.
// Run: node test/financial-test.mjs
import { buildExitFigures, historyStats, investigate } from "../src/agent/dissent.js";

let pass = true;
const check = (name, cond) => {
  console.log(`${cond ? "ok" : "FAIL"} - ${name}`);
  if (!cond) pass = false;
};

// 1. Exit figures: shortfall, rounding, gains, no route, failures.
{
  const built = buildExitFigures(
    [1000, 5000, 10000],
    [
      { ok: true, outUsd: 4.977, priceImpactPct: 0.46, route: ["jupiter"] },
      { ok: true, outUsd: 24.885, priceImpactPct: 0.46, route: ["jupiter"] },
      { ok: true, outUsd: 49.57595, priceImpactPct: 0.85, route: ["jupiter"] },
    ],
    200
  );
  check("three exit figures built", built.exit.length === 3 && built.noExitRoute === false && built.failed.length === 0);
  check("$1000 returns $995.40", built.exit[0].receivedUsd === 995.4 && built.exit[0].shortfallPct === 0.46);
  check("$10000 returns $9915.19", built.exit[2].receivedUsd === 9915.19 && built.exit[2].shortfallPct === 0.85);
  check("price impact passes through", built.exit[2].priceImpactPct === 0.85 && built.exit[2].route[0] === "jupiter");
  const gain = buildExitFigures([1000], [{ ok: true, outUsd: 5.021, priceImpactPct: -0.42, route: ["jupiter"] }], 200);
  check("a quote above spot is a gain", gain.exit[0].receivedUsd === 1004.2 && gain.exit[0].shortfallPct === -0.42);
  const noRoute = buildExitFigures([1000], [{ ok: false, error: "NO_ROUTES_FOUND for this pair" }], 200);
  check("no routes is a verified fact, not a failure", noRoute.noExitRoute === true && noRoute.exit.length === 0 && noRoute.failed.length === 0);
  const failed = buildExitFigures([1000, 5000], [{ ok: false, error: "timeout" }, { ok: true, outUsd: 24.885, priceImpactPct: 0.1, route: [] }], 200);
  check("a failed quote is listed, the good one still builds", failed.failed.length === 1 && failed.failed[0].size === 1000 && failed.exit.length === 1);
}

// 2. Liquidity: token level wins, pool level is the fallback, and the
// fallback is labelled as pool level.
const call = { id: "mock", endpoint: "mock", url: "mock", at: new Date().toISOString() };
function mockClient({ tokenLiquidity, tokenVolume, poolReserve, poolVolume }) {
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
            volume_usd: { h24: tokenVolume },
            total_reserve_in_usd: tokenLiquidity,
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
              reserve_in_usd: poolReserve,
              volume_usd: { h24: poolVolume },
              price_change_percentage: { h24: -2 },
            },
          },
        ],
      },
      call,
    }),
    topHolders: async () => ({ ok: false, status: 404, call }),
    call: async () => ({ data: { solana: { usd: 200 } }, call }),
    poolOHLCV: async () => ({ ok: false, status: 404, call }),
  };
}
{
  const tokenLevel = await investigate(
    mockClient({ tokenLiquidity: 500000, tokenVolume: 1000000, poolReserve: 10000, poolVolume: 200000 }),
    "TESTFIN1111111111111111111111111111111111111"
  );
  check("token liquidity wins over the pool", tokenLevel.figures.liquidityUsd === 500000);
  check("turnover is volume over liquidity", tokenLevel.figures.turnover24h === 2);
  const poolLevel = await investigate(
    mockClient({ tokenLiquidity: null, tokenVolume: null, poolReserve: 10000, poolVolume: 200000 }),
    "TESTFIN2111111111111111111111111111111111111"
  );
  check("pool liquidity is the fallback", poolLevel.figures.liquidityUsd === 10000 && poolLevel.figures.liquiditySource === "deepest pool");
  check("pool volume is the fallback", poolLevel.figures.volume24hUsd === 200000 && poolLevel.figures.volumeSource === "deepest pool");
  check("pool fallback turnover is 20", poolLevel.figures.turnover24h === 20);
}

// 3. Holder concentration: the Pro shape and the dev shape both sum
// the top 10 percentages.
{
  const pro = await investigate(
    {
      ...mockClient({ tokenLiquidity: 100000, tokenVolume: 200000, poolReserve: 100000, poolVolume: 200000 }),
      topHolders: async () => ({
        ok: true,
        data: { data: { attributes: { holders: [{ percentage: 12.5 }, { percentage: 10 }, { percentage: 8.25 }, { percentage: 5 }, { percentage: 4.82 }] } } },
        call,
      }),
    },
    "TESTFIN3111111111111111111111111111111111111"
  );
  check("Pro shape sums the top 10", pro.figures.top10SharePct === 40.57);
  const dev = await investigate(
    {
      ...mockClient({ tokenLiquidity: 100000, tokenVolume: 200000, poolReserve: 100000, poolVolume: 200000 }),
      topHolders: async () => ({
        ok: true,
        data: { data: [{ attributes: { percentage: 20 } }, { attributes: { percentage: 15 } }, { attributes: { percentage: 10 } }] },
        call,
      }),
    },
    "TESTFIN4111111111111111111111111111111111111"
  );
  check("dev shape sums the top 10", dev.figures.top10SharePct === 45);
  const many = await investigate(
    {
      ...mockClient({ tokenLiquidity: 100000, tokenVolume: 200000, poolReserve: 100000, poolVolume: 200000 }),
      topHolders: async () => ({
        ok: true,
        data: { data: { attributes: { holders: Array.from({ length: 15 }, () => ({ percentage: 5 })) } } },
        call,
      }),
    },
    "TESTFIN5111111111111111111111111111111111111"
  );
  check("only the top 10 count, not all 15", many.figures.top10SharePct === 50);
}

// 4. Drawdown and daily volatility from the close series.
{
  const flat = historyStats([100, 100, 100, 100]);
  check("flat series has no drawdown and no volatility", flat.drawdown30dPct === 0 && flat.volatility30dPct === 0 && flat.change30dPct === 0);
  const crash = historyStats([100, 90, 80, 50, 60]);
  check("crash drawdown is 50", crash.drawdown30dPct === 50);
  check("crash change is down 40", crash.change30dPct === -40);
  const swing = historyStats([100, 110, 99, 109, 98]);
  check("swinging series has high volatility", swing.volatility30dPct > 8);
  const rising = historyStats([100, 101, 102, 103]);
  check("rising series has no drawdown", rising.drawdown30dPct === 0);
  check("too few closes give nulls", historyStats([100]).drawdown30dPct === null && historyStats([]).volatility30dPct === null);
}

console.log(pass ? "FINANCIAL TEST: PASS" : "FINANCIAL TEST: FAIL");
process.exit(pass ? 0 : 1);
