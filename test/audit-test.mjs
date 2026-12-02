// Unit tests for the live-site audit fixes: heading dedupe, the
// "No risk fired" wording, chart direction and dates, price rounding,
// holders separators, sources as links, the exit gain note, the share
// link, the portfolio merge, the Blink title and the /api/watch
// watched count. No network: every render uses fixture verdicts.
// Run: node test/audit-test.mjs
import { verdictPage, portfolioPage, howItWorksPage } from "../src/web/pages.js";
import { buildActionGet } from "../src/solana/blink.js";
import { runWatch, watchVerdict } from "../src/watch/run.js";
import { getStore, readWatchList, writeWatchList, readLastRun, writeLastRun } from "../src/agent/store.js";
import { rmSync } from "node:fs";

let pass = true;
const check = (name, cond) => {
  console.log(`${cond ? "ok" : "FAIL"} - ${name}`);
  if (!cond) pass = false;
};

function baseVerdict(over = {}) {
  return {
    mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
    ok: true,
    figures: {
      name: "Bonk",
      symbol: "Bonk",
      priceUsd: 0.000002170533691,
      marketCapUsd: 190994516,
      liquidityUsd: 1427291,
      volume24hUsd: 8546058,
      top10SharePct: 40.57,
      turnover24h: 5.99,
      change30dPct: 32.11,
      drawdown30dPct: 7.63,
      volatility30dPct: 4.84,
      history30d: Array.from({ length: 30 }, (_, i) => 0.00000218 + i * 0.000000002),
      exit: [{ sizeUsd: 1000, receivedUsd: 1004.2, shortfallPct: -0.42, priceImpactPct: 0.1, route: ["jupiter"] }],
      security: { scoreNormalised: 7, mintAuthoritySet: false, freezeAuthoritySet: false, risks: [], totalHolders: 2126663, rugged: false, at: "2026-12-02T08:18:00.000Z" },
    },
    risks: [],
    facts: ["Jupiter stops finding a route to sell."],
    bestCase: ["The top 10 accounts own 40.57% of the supply."],
    caseAgainst: "The top 10 accounts own 40.57% of the supply.",
    couldNotVerify: [],
    calls: [{ id: "c1", endpoint: "/onchain/networks/solana/tokens/{mint}", url: "https://pro-api.coingecko.com/api/v3/onchain/networks/solana/tokens/abc", at: "2026-12-02T08:18:00.000Z" }],
    bearStrength: { score: 16, label: "Easy to leave", parts: [{ label: "Volume above liquidity", points: 8 }, { label: "Concentration", points: 8 }] },
    ...over,
  };
}

// 1. Heading: symbol dropped when it repeats the name, uppercased otherwise.
const bonkPage = verdictPage(baseVerdict(), { shareUrl: "https://dissent-agent-seven.vercel.app/investigate?mint=DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263" });
check("Bonk heading has no (Bonk)", !bonkPage.includes("Bonk (Bonk)") && bonkPage.includes(">Bonk<"));
const trumpPage = verdictPage(
  baseVerdict({ figures: { ...baseVerdict().figures, name: "OFFICIAL TRUMP", symbol: "TRUMP" } }),
  {}
);
check("TRUMP heading shows (TRUMP)", trumpPage.includes("OFFICIAL TRUMP") && trumpPage.includes("(TRUMP)"));

// 2. "No risk fired" is gone.
check("no risk fired wording is gone", !bonkPage.includes("No risk fired") && bonkPage.includes("Nothing crossed a risk line"));

// 3. Chart: green on a rise, red on a fall, dated caption.
check("rising chart is green", bonkPage.includes('stroke="#2EE66B"'));
check("chart caption has dates", /From \$0\.00000218 on \d+ [A-Za-z]+ to \$0\.00000224 on \d+ [A-Za-z]+/.test(bonkPage));
const fallingPage = verdictPage(
  baseVerdict({ figures: { ...baseVerdict().figures, history30d: Array.from({ length: 30 }, (_, i) => 0.00000276 - i * 0.000000002), change30dPct: -32.11 } }),
  {}
);
check("falling chart is red", fallingPage.includes('stroke="#F0524D"'));

// 4. Price rounding and holders separators.
check("price is rounded", bonkPage.includes("$0.00000217") && !bonkPage.includes("0.000002170533691"));
check("holders have separators", bonkPage.includes("2,126,663"));

// 5. Sources are links and the share link shows its URL.
check("sources are links", bonkPage.includes('<a href="https://pro-api.coingecko.com/api/v3/onchain/networks/solana/tokens/abc">'));
check("share link shows the URL", bonkPage.includes("Share this verdict:") && bonkPage.includes("dissent-agent-seven.vercel.app/investigate?mint="));

// 6. Exit gain note appears only when a quote beats spot.
check("gain note present", bonkPage.includes("A quote can return slightly more than the spot value"));
const noGainPage = verdictPage(
  baseVerdict({ figures: { ...baseVerdict().figures, exit: [{ sizeUsd: 1000, receivedUsd: 995.4, shortfallPct: 0.46, priceImpactPct: 0.1, route: ["jupiter"] }] } }),
  {}
);
check("gain note absent without a gain", !noGainPage.includes("A quote can return slightly more than the spot value"));

// 7. Portfolio: one ranked list, top 6 rule, linked rest, gain label, one facts heading.
function holding(mint, name, symbol, valueUsd, score, shortfallPct, withRisk) {
  return {
    mint,
    valueUsd,
    verdict: {
      ok: true,
      mint,
      figures: { name, symbol, top10SharePct: 40.57, turnover24h: 5.99, change30dPct: 32.11, exit: [{ sizeUsd: 10000, receivedUsd: 10000 - shortfallPct * 100, shortfallPct }] },
      risks: withRisk ? [{ id: "top10", title: "A few accounts own most of it", figures: [], confidence: "High" }] : [],
      facts: ["The top 10 accounts fall below 50%."],
      bestCase: withRisk ? [] : ["The top 10 accounts own 40.57% of the supply."],
      caseAgainst: "The top 10 accounts own 40.57% of the supply.",
      bearStrength: { score, label: "Easy to leave", parts: [] },
    },
  };
}
const portfolio = portfolioPage("51yZyDSnec4xnUv7XLRVYcDyV4x3wUtzrDcRaYbmQU5j", {
  holdings: [{ mint: "a", valueUsd: 100 }, { mint: "b", valueUsd: 90 }, { mint: "c", valueUsd: 80 }, { mint: "d", valueUsd: 70 }, { mint: "e", valueUsd: 60 }, { mint: "f", valueUsd: 50 }],
  investigated: [
    holding("MINTAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", "OFFICIAL TRUMP", "TRUMP", 100, 36, 0.24, true),
    holding("MINTBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB", "Moo Deng", "MOODENG", 90, 22, -0.01, true),
    holding("MINTCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC", "Bonk", "Bonk", 80, 16, -0.01, false),
    holding("MINTDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD", "dogwifhat", "WIF", 70, 10, 0.5, false),
  ],
  rest: [{ mint: "2qEHjDxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxpump", valueUsd: 3672216 }],
  totalValueUsd: 105210916,
});
check("no separate strongest bear cases section", !portfolio.includes("Strongest bear cases"));
check("ranked list keeps the memos", portfolio.includes("The case against holding:") && portfolio.includes("Full verdict →"));
check("lede states the top 6 rule", portfolio.includes("Investigated the top 4 by value"));
check("rest rows link to investigate", portfolio.includes('<a href="/investigate?mint=2qEHjD'));
check("negative shortfall is a gain", portfolio.includes("gain 0.01%") && !portfolio.includes("-0.01% shortfall"));
check("one facts heading", portfolio.includes("The three facts that would prove you wrong") && !portfolio.includes("What would kill this bear case") && !portfolio.includes("What would change this"));
check("portfolio uses accounts wording", portfolio.includes("Top 10 accounts:") && !portfolio.includes("Top 10 holders:"));

// 8. Blink: name in the title, symbol in the href, fallback without one.
const action = buildActionGet({ mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", symbol: "BONK", pct: 10, baseUrl: "https://dissent-agent-seven.vercel.app" });
check("Blink title uses the name", action.title === "Derisk BONK · Dissent");
check("Blink href carries the symbol", action.links.actions[0].href.includes("symbol=BONK"));
const actionNoSymbol = buildActionGet({ mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", pct: 10, baseUrl: "https://dissent-agent-seven.vercel.app" });
check("Blink falls back to truncated mint", actionNoSymbol.title === "Derisk DezXAZ8z · Dissent");

// 9. How it works: couldNotVerify is its own section, armed sentence gone.
const how = howItWorksPage();
check("couldNotVerify is not a chip", !how.includes('<span class="chip">What it could not verify</span>') && how.includes("<h2 class=\"section\">What it could not verify</h2>"));
check("armed sentence is gone", !how.includes("Armed auto derisk"));

// 10. /api/watch reports how many mints it watches.
const store = getStore();
const prevList = await readWatchList(store);
const prevLastRun = await readLastRun(store);
// The mock client investigates any mint in the real watch list, so the
// run may check those too. Snapshot their entries and restore them
// afterwards, or the mock snapshots (liquidity 100000, bear strength 0)
// pollute real watch state and record false downgrades — as happened
// on 2 Dec, when this section wrote mock 0s into the GOAT, POPCAT and
// MOODENG entries and recorded downgrades that never happened.
// The mock must also clear Data Confidence 40 (pool + holder + history
// figures present), or the degraded-data guard skips every mint and
// the run checks nothing.
import { readWatchEntry as readEntryForAudit, writeWatchEntry as writeEntryForAudit } from "../src/agent/store.js";
const prevEntries = {};
for (const m of prevList) {
  const e = await readEntryForAudit(store, m);
  if (e) prevEntries[m] = e;
}
try {
  const MINT = "TESTAUDIT11111111111111111111111111111111";
  await watchVerdict(
    { ok: true, mint: MINT, figures: { name: "Audit", symbol: "AUDIT", liquidityUsd: 100000, volume24hUsd: 200000, top10SharePct: 10, exit: [] }, bearStrength: { score: 0, label: "Easy to leave", parts: [] }, facts: [] },
    store
  );
  await writeWatchList(store, [MINT, ...prevList.filter((m) => m !== MINT)]);
  const mockClient = {
    token: async () => ({ ok: true, data: { data: { attributes: { name: "Audit", symbol: "AUDIT", price_usd: null, decimals: 9, market_cap_usd: null, fdv_usd: null, volume_usd: { h24: 200000 }, total_reserve_in_usd: 100000, total_supply: "1000000000" } } }, call: { id: "mock", endpoint: "mock", url: "mock", at: new Date().toISOString() } }),
    tokenPools: async () => ({
      ok: true,
      data: {
        data: [
          {
            attributes: {
              address: "POOL1111111111111111111111111111111111111111",
              dex_id: "raydium",
              reserve_in_usd: 100000,
              volume_usd: { h24: 200000 },
              price_change_percentage: { h24: -2 },
            },
          },
        ],
      },
      call: { id: "mock", endpoint: "mock", url: "mock", at: new Date().toISOString() },
    }),
    topHolders: async () => ({
      ok: true,
      data: { data: { attributes: { holders: Array.from({ length: 10 }, () => ({ percentage: 1 })) } } },
      call: { id: "mock", endpoint: "mock", url: "mock", at: new Date().toISOString() },
    }),
    call: async () => ({ data: { solana: { usd: 200 } }, call: { id: "mock", endpoint: "mock", url: "mock", at: new Date().toISOString() } }),
    poolOHLCV: async () => ({
      ok: true,
      data: { data: { attributes: { ohlcv_list: Array.from({ length: 30 }, (_, i) => [0, 0, 0, 0, 1 + i * 0.01]) } } },
      call: { id: "mock", endpoint: "mock", url: "mock", at: new Date().toISOString() },
    }),
  };
  const run = await runWatch(mockClient, store, { minIntervalMs: 0 });
  check("watch reports watched count", run.watched >= 1 && run.checked >= 1);
} finally {
  await writeWatchList(store, prevList);
  if (prevLastRun) await writeLastRun(store, prevLastRun);
  else rmSync("state/watch/watch--lastrun.json", { force: true });
  rmSync("state/watch/watch--TESTAUDIT11111111111111111111111111111111.json", { force: true });
  for (const [m, e] of Object.entries(prevEntries)) await writeEntryForAudit(store, e);
}

// 11. Store accepts both Vercel KV variable name pairs.
import { getStore as getStoreForNames } from "../src/agent/store.js";
const savedUpstashUrl = process.env.UPSTASH_REDIS_REST_URL;
const savedUpstashToken = process.env.UPSTASH_REDIS_REST_TOKEN;
const savedKvUrl = process.env.KV_REST_API_URL;
const savedKvToken = process.env.KV_REST_API_TOKEN;
delete process.env.UPSTASH_REDIS_REST_URL;
delete process.env.UPSTASH_REDIS_REST_TOKEN;
delete process.env.KV_REST_API_URL;
delete process.env.KV_REST_API_TOKEN;
check("no vars means file backend", getStoreForNames().backend === "file");
process.env.KV_REST_API_URL = "https://example.upstash.io";
process.env.KV_REST_API_TOKEN = "kv-token";
check("KV_* pair means upstash backend", getStoreForNames().backend === "upstash");
process.env.UPSTASH_REDIS_REST_URL = "https://other.upstash.io";
process.env.UPSTASH_REDIS_REST_TOKEN = "upstash-token";
check("UPSTASH_* pair wins when both are set", getStoreForNames().backend === "upstash");
if (savedUpstashUrl !== undefined) process.env.UPSTASH_REDIS_REST_URL = savedUpstashUrl; else delete process.env.UPSTASH_REDIS_REST_URL;
if (savedUpstashToken !== undefined) process.env.UPSTASH_REDIS_REST_TOKEN = savedUpstashToken; else delete process.env.UPSTASH_REDIS_REST_TOKEN;
if (savedKvUrl !== undefined) process.env.KV_REST_API_URL = savedKvUrl; else delete process.env.KV_REST_API_URL;
if (savedKvToken !== undefined) process.env.KV_REST_API_TOKEN = savedKvToken; else delete process.env.KV_REST_API_TOKEN;

console.log(pass ? "AUDIT TEST: PASS" : "AUDIT TEST: FAIL");
process.exit(pass ? 0 : 1);
