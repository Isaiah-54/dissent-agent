# Dissent

An AI agent for Solana that builds the strongest sourced bear case against a token you are about to buy — then acts on it.

You give it a token. It investigates with live CoinGecko and onchain data, argues against your trade with every figure linked to the data behind it, sets its own watch on the triggers it found, and acts when one fires: alert, a Blink to derisk, and a published verdict. In armed mode it derisks to USDC by itself, inside limits you set, on devnet with play money.

The verdict is written as a memo, not a risk list. Paste a wallet and Dissent ranks its holdings by **bear strength**, strongest first; open one and the memo makes the case against holding, lists the key numbers, and names the three facts that would kill the bear case. When no risk fires it still argues: the best available bear case is the sourced facts nearest to a risk line. Bear strength is 0 to 100, higher is a stronger case against holding, and the page shows the working: the deductions that built the number.

Track: **AI Agents** — Long Tail, CoinGecko API x Superteam, 1–15 Dec 2026.

## The loop

1. **Investigate** — price history, liquidity and exit depth, holder concentration, volume, drawdown and volatility, plus security flags from RugCheck (mint and freeze authority, risk score, named risks). All live data.
2. **Verdict** — the bear case as a memo: the argument against holding, the key numbers, the three facts that would prove you wrong, and three independent scores with their breakdowns (Exit Health, Bear Strength, Data Confidence). Every risk shows a confidence (High when every figure came from a live call at token level, Medium when a figure fell back to pool level data). No number without a citation. A figure that cannot be sourced is listed under what could not be verified; it never becomes a risk. The memo paragraph is written by Gemini (free tier) from the structured numbers when `GEMINI_API_KEY` is set; without a key, or if the model fails, the structured text ships instead.
3. **Watch** — the agent sets its own triggers from the verdict (top holder sells, liquidity drops, volume dries up) and keeps watching: every investigation is watched automatically, `GET /api/watch` re-investigates on a schedule and records alerts, and `/track-record` shows every verdict then vs now.
4. **Act** — a trigger fires: alert + a Blink that derisks in one click. Armed mode: the agent derisks itself, within your policy.
5. **Publish** — the verdict goes up as a shareable note, so the dissent is on the record.

## Scoring: three independent metrics

The verdict shows three numbers, each computed on its own from the live figures, each with its parts breakdown on the page. They are independent on purpose: a token can be easy to leave and still have a strong case against it.

- **Exit Health (100 = easy to exit):** start at 100. The $10,000 exit shortfall costs 4 points per percent, capped at 40. 24h turnover above 10x liquidity costs 15, above 5x costs 8. Liquidity below $10,000 costs 20, below $100,000 costs 10. No route to sell at all scores 0. Labels: 80+ Easy to leave, 60+ Leaving costs a little, 40+ Leaving costs you, 20+ Hard to leave, below 20 Almost no way out.
- **Bear Strength (100 = strong evidence against holding):** start at 0 and add. Top 10 accounts above 50% adds 15, above 30% adds 8. A set mint authority adds 15, a set freeze authority adds 10, each danger level RugCheck flag adds 10 (up to two). A 30 day drawdown above 50% adds 10, above 30% adds 5. Daily price swings above 8% add 8, above 5% add 4. Turnover above 10x adds 15, above 5x adds 8. No route to sell at all scores 100. Labels: 80+ Strong case against holding, 60+ Real case against holding, 40+ Some case against holding, 20+ Weak case against holding, below 20 Almost no case against holding. The portfolio ranks by this number, strongest first.
- **Data Confidence (100 = complete, reliable evidence):** six weighted sources. Token figures 20, pool figures 15, holder figures 15, RugCheck report 15, 30 day history 15, exit quotes 20. A source counts when it was fetched live in this investigation; a missing source lowers the number and is named on the page. Labels: 80+ Solid evidence, 60+ Most evidence present, 40+ Some evidence missing, below 40 Most evidence missing.

A missing figure never moves a score: a null liquidity is not thin liquidity, a missing security report is not a clean token, a missing history figure is not price stability, and a missing pillar is listed under what could not be verified. Missing data never reads as zero risk: the metrics that depend on a missing figure say so by contributing nothing, and Data Confidence drops instead.

## Working, simulated and incomplete

What works live, what is simulated, and what is not built — stated plainly, so a judge can tell the difference.

**Working live:** investigation from CoinGecko Pro, Jupiter exit quotes and RugCheck; the three metric scores with parts breakdowns; the adversarial memo and the three kill facts; the autonomous watch (triggers, alerts, downgrades, track record with then vs now and strengthened or weakened on each re-check); the portfolio ranking by bear strength; the Blink derisk (the user signs in their own wallet); the Vercel KV store for watch persistence; the shareable verdict note.

**Simulated or demonstration only:** the armed auto-derisk runs on devnet with play money against a live quote — a paper trade, not a Jupiter swap, because Jupiter is mainnet only. Simulated watch events (used in drills and tests) are tagged "simulated" on the page and never mixed with real ones. The demo video shows a live site, not a staged one.

**Incomplete or not built:** in page wallet connect (the portfolio takes a pasted address; the Blink connects inside the Action); a post-signing transaction signature and explorer link after a Blink derisk (the Action returns the transaction to sign; the site does not yet show the result); comparable tokens (same-category comparison was in the early plan and is not in the product); honeypot and sell-tax checks, contract verification and look-alike detection (not built); price predictions and buy recommendations (deliberately not built — the agent argues one side only).

## Assessment for judges

Dissent does one job and proves it with receipts: CoinGecko tells you the price, Dissent tells you whether you can leave. The proof case is a thin fresh token where CoinGecko shows a price and Jupiter finds no route to sell at all — the verdict says so and scores it 100 bear strength. Every figure in a verdict traces to a live call with a timestamp, every score shows its working, and the track record keeps the misses: when the bear case weakens by 10 points or more, the page says Dissent was wrong, with the numbers and the date. The watch is the part that keeps working after the verdict: it re-investigates on a schedule, fires on liquidity, volume, exit cost and holder selling, and skips a run whose evidence is too broken to trust. The honest limits are the armed mode (devnet paper trade, clearly labelled) and the missing in-page wallet connect. Usefulness is the bet: a trader who checks the exit before the entry.

## How CoinGecko API is used

Every figure comes from the CoinGecko Pro API (Analyst plan for hackathon builders): onchain token prices and pool OHLCV, token pools, top holders, simple price for SOL, and token prices for wallet holdings. The agent cites the API call behind every number, the way the Builder Kit's market-agent recipe does. Wallet holdings themselves are read from Solana RPC (token accounts by owner), priced with CoinGecko token prices; the exit quotes come from Jupiter; the security flags come from RugCheck (free, no key). Drawdown and volatility are arithmetic on the 30 day close series the OHLCV call already returned.

Data by CoinGecko API.

## How Solana is used

The site is read-only: paste a Solana wallet address and Dissent ranks its holdings, no wallet connection and no signing. The one-click derisk is a Solana Blink (Action): the user connects their wallet inside the Action and signs the Jupiter swap themselves; nothing moves without them. The armed mode executes a Jupiter swap on devnet with play money. Jupiter is mainnet-only, so the devnet derisk is a signed devnet transaction against a live quote, not a token swap: a paper-trade demonstration, which the track brief allows. Watches read onchain pool and holder state.

## Setup

```
cp .env.example .env   # add COINGECKO_API_KEY
npm install
npm test               # unit tests, no network except the live ones
npm run agent          # one investigation: node src/agent/run.js <token-mint>
npm run dev            # web demo: http://localhost:3000
```

Node 22 or later. Keys stay in `.env`, never in the repo.

## Deploy on Vercel

The app is Vercel-ready: every route runs as one serverless function
(`api/app.js`, rewrites in `vercel.json`). Import the repo in Vercel
and set one environment variable in the project settings:

- `COINGECKO_API_KEY` — your CoinGecko Pro (Analyst) key. Without it,
  the onchain endpoints return 401 and investigations fail.

The watch needs one more step in the Vercel dashboard: create a KV
store (Storage → Create → KV) and link it to the project. Vercel
injects `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`
automatically; without them the watch runs but nothing persists across
invocations (the verdict page shows no watch history). The daily cron
in `vercel.json` pings `/api/watch` at 06:00 UTC as a backup; a
30 minute external ping of the same endpoint is the primary schedule.

No other setup is needed. On the Hobby plan, functions are capped at
10 seconds. A single investigation takes about 6 seconds on the slow
dev data path and less on Pro, because the independent CoinGecko calls
and the two Jupiter quotes run in parallel. A portfolio check runs six
investigations in parallel and is the closest to the limit: it is fast
on Pro (50 requests a second) and slower on the free dev data path,
where the burst hits the free tier. The demo wallet key and the verdict
history stay local; nothing secret is committed.

## Screenshots

Live demo running on local dev (Pro data, 2 Dec 2026, redesigned frontend):

![Dissent landing — paste a Solana token mint](docs/screenshots/01-landing.png)
![Dissent verdict for BONK — live Pro figures, every number cited](docs/screenshots/02-verdict-bonk.png)

## What it is not

Not a premium tracker, not a screener, not a cheerleader agent. It does one job: talk you out of a bad trade, with receipts, and act when the facts move against you.
