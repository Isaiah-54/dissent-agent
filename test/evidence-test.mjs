// Unit tests for the Evidence Room gaps: RugCheck parsing, security
// deductions in the score, per-risk confidence, the pool-vs-owner
// wording, and the homepage live sections. The investigate runs use a
// mock client with no price, so no Jupiter call ever happens; the
// RugCheck parser test feeds a sample report with no network.
// Run: node test/evidence-test.mjs
import { investigate, exitScore, bearStrength } from "../src/agent/dissent.js";
import { parseRugcheckReport } from "../src/solana/rugcheck.js";
import { landingPage, verdictPage } from "../src/web/pages.js";

let pass = true;
const check = (name, cond) => {
  console.log(`${cond ? "ok" : "FAIL"} - ${name}`);
  if (!cond) pass = false;
};

const call = { id: "mock", endpoint: "mock", url: "mock", at: new Date().toISOString() };
const ohlcv = {
  ok: true,
  data: { data: { attributes: { ohlcv_list: Array.from({ length: 30 }, (_, i) => [0, 0, 0, 0, 1 + i * 0.01]) } } },
  call,
};

// 1. RugCheck parser: a clean report and a hostile one.
const clean = parseRugcheckReport({
  score_normalised: 7,
  mintAuthority: null,
  freezeAuthority: null,
  risks: [{ name: "Mutable metadata", level: "warn", description: "Token metadata can be changed by the owner" }],
  totalHolders: 2126663,
  rugged: false,
});
check("clean report parses", clean?.scoreNormalised === 7 && clean?.mintAuthoritySet === false && clean?.freezeAuthoritySet === false && clean?.risks?.length === 1 && clean?.totalHolders === 2126663);
const hostile = parseRugcheckReport({
  score_normalised: 82,
  mintAuthority: "9AhKqLR67hwapvG8SA2JFXaCshXc9nALJjpKaHZrsbkw",
  freezeAuthority: "9AhKqLR67hwapvG8SA2JFXaCshXc9nALJjpKaHZrsbkw",
  risks: [{ name: "High holder concentration", level: "danger", description: "" }],
  totalHolders: 12,
  rugged: false,
});
check("hostile report parses", hostile?.mintAuthoritySet === true && hostile?.freezeAuthoritySet === true && hostile?.risks?.[0]?.level === "danger");
check("null report parses to null", parseRugcheckReport(null) === null);

// 2. Security deductions live in Bear Strength, not in Exit Health:
// a set mint authority is a case against holding, not an exit cost.
const cleanBear = bearStrength({ exit: [], security: clean });
check("clean security moves nothing", !cleanBear.parts.some((p) => p.label.includes("authority") || p.label.includes("RugCheck")));
const hostileBear = bearStrength({ exit: [], security: hostile });
const hostileLabels = hostileBear.parts.map((p) => p.label);
check("mint authority adds 15 to bear strength", hostileBear.parts.find((p) => p.label === "Mint authority set")?.points === 15);
check("freeze authority adds 10 to bear strength", hostileBear.parts.find((p) => p.label === "Freeze authority set")?.points === 10);
check("danger flag adds 10 to bear strength", hostileLabels.some((l) => l.startsWith("RugCheck danger flag")));
check("missing security moves nothing", !bearStrength({ exit: [], security: null }).parts.some((p) => p.label.includes("authority")));
const hostileExit = exitScore({ exit: [], security: hostile });
check("security does not move Exit Health", hostileExit.score === 100 && hostileExit.parts.length === 0);

// 3. Per-risk confidence: pool-level figures give Medium, token-level High.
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
    poolOHLCV: async () => ohlcv,
  };
}
const poolVerdict = await investigate(
  mockClient({ tokenLiquidity: null, tokenVolume: null, poolReserve: 10000, poolVolume: 200000 }),
  "TESTPOOL1111111111111111111111111111111111"
);
const poolRisk = poolVerdict.risks.find((r) => r.id === "turnover");
check("pool-level turnover risk fires", poolRisk != null);
check("pool-level risk confidence is Medium", poolRisk?.confidence === "Medium");
const tokenVerdict = await investigate(
  mockClient({ tokenLiquidity: 10000, tokenVolume: 200000, poolReserve: 10000, poolVolume: 200000 }),
  "TESTTOKEN111111111111111111111111111111111"
);
const tokenRisk = tokenVerdict.risks.find((r) => r.id === "turnover");
check("token-level turnover risk fires", tokenRisk != null);
check("token-level risk confidence is High", tokenRisk?.confidence === "High");

// 4. Pool-vs-owner wording: no risk or fact calls the top 10 "holders".
const allText = JSON.stringify([poolVerdict, tokenVerdict]);
check("no top 10 holders wording", !allText.includes("top 10 holders") && !allText.includes("Top 10 holders"));

// 5. Homepage live sections with real data and with none.
const latest = {
  mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
  name: "Bonk",
  symbol: "BONK",
  bearStrength: { score: 20, label: "Hard to leave", parts: [] },
  facts: ["Jupiter stops finding a route to sell.", "Selling $10,000 loses more than 5%.", "The top 10 accounts rise above 50%."],
  figures: {
    exit: [
      { sizeUsd: 1000, receivedUsd: 995.4, shortfallPct: 0.46 },
      { sizeUsd: 5000, receivedUsd: 4977, shortfallPct: 0.46 },
      { sizeUsd: 10000, receivedUsd: 9915.19, shortfallPct: 0.85 },
    ],
  },
  updatedAt: "2026-12-02T07:45:36.777Z",
  history: [
    { at: "2026-12-02T07:45:00.000Z", bearStrength: 20 },
    { at: "2026-12-02T07:46:00.000Z", bearStrength: 20 },
  ],
  alerts: [],
};
const landing = landingPage({ latest, entries: [latest], lastRun: "2026-12-02T07:45:36.777Z" });
check("landing has live intelligence", landing.includes("Live intelligence") && landing.includes("Bonk") && landing.includes("bear strength 20 out of 100"));
check("landing has evidence section", landing.includes("Evidence, not opinions") && landing.includes("Selling $10000 returns $9915.19"));
check("landing has accountability", landing.includes("Accountability") && landing.includes("See the full track record"));
const emptyLanding = landingPage({});
check("empty landing is honest", emptyLanding.includes("No verdicts watched yet") && emptyLanding.includes("No evidence yet") && emptyLanding.includes("No verdicts on the record yet"));

// 6. Verdict page: security section and confidence line render.
const verdict = {
  mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
  ok: true,
  figures: {
    name: "Bonk",
    symbol: "BONK",
    priceUsd: 0.00000218,
    marketCapUsd: 191600000,
    liquidityUsd: 1390000,
    volume24hUsd: 901000,
    top10SharePct: 40.57,
    turnover24h: 0.65,
    exit: [{ sizeUsd: 10000, receivedUsd: 9915.19, shortfallPct: 0.85, priceImpactPct: 0.1, route: ["jupiter"] }],
    security: clean,
  },
  risks: [
    {
      rank: 1,
      id: "top10",
      title: "A few accounts own most of it",
      confidence: "High",
      flipsIf: "The top 10 accounts fall below 50%.",
      figures: [{ label: "top 10 accounts share", value: "40.57%", source: "top_holders" }],
    },
  ],
  facts: ["The top 10 accounts fall below 50%."],
  bestCase: [],
  caseAgainst: "The top 10 accounts own 40.57% of the supply.",
  couldNotVerify: [],
  calls: [{ id: "c1", endpoint: "/onchain/networks/solana/tokens/{mint}", url: "mock", at: "2026-12-02T07:45:00.000Z" }],
  bearStrength: { score: 20, label: "Hard to leave", parts: [] },
};
const page = verdictPage(verdict, {});
check("verdict shows security section", page.includes("Security") && page.includes("Mint authority") && page.includes("Renounced") && page.includes("RugCheck risk score"));
check("verdict shows confidence", page.includes("Confidence: High"));
check("verdict labels top 10 as accounts", page.includes("Top 10 accounts") && !page.includes("Top 10 holders"));

console.log(pass ? "EVIDENCE TEST: PASS" : "EVIDENCE TEST: FAIL");
process.exit(pass ? 0 : 1);
