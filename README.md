# Dissent

An AI agent for Solana that builds the strongest sourced bear case against a token you are about to buy — then acts on it.

You give it a token. It investigates with live CoinGecko and onchain data, argues against your trade with every figure linked to the data behind it, sets its own watch on the triggers it found, and acts when one fires: alert, a Blink to derisk, and a published verdict. In armed mode it derisks to USDC by itself, inside limits you set, on devnet with play money.

The verdict is written as a memo, not a risk list. Paste a wallet and Dissent ranks its holdings by **bear strength**, strongest first; open one and the memo makes the case against holding, lists the key numbers, and names the three facts that would kill the bear case. When no risk fires it still argues: the best available bear case is the sourced facts nearest to a risk line. Bear strength is 0 to 100, higher is a stronger case against holding, and the page shows the working: the deductions that built the number.

Track: **AI Agents** — Long Tail, CoinGecko API x Superteam, 1–15 Dec 2026.

## The loop

1. **Investigate** — price history, liquidity and exit depth, holder concentration, volume, drawdown and volatility, plus security flags from RugCheck (mint and freeze authority, risk score, named risks). All live data.
2. **Verdict** — the bear case as a memo: the argument against holding, the key numbers, the three facts that would prove you wrong, and the bear strength score with its breakdown. Every risk shows a confidence (High when every figure came from a live call at token level, Medium when a figure fell back to pool level data). No number without a citation. A figure that cannot be sourced is listed under what could not be verified; it never becomes a risk. The memo paragraph is written by Gemini (free tier) from the structured numbers when `GEMINI_API_KEY` is set; without a key, or if the model fails, the structured text ships instead.
3. **Watch** — the agent sets its own triggers from the verdict (top holder sells, liquidity drops, volume dries up) and keeps watching: every investigation is watched automatically, `GET /api/watch` re-investigates on a schedule and records alerts, and `/track-record` shows every verdict then vs now.
4. **Act** — a trigger fires: alert + a Blink that derisks in one click. Armed mode: the agent derisks itself, within your policy.
5. **Publish** — the verdict goes up as a shareable note, so the dissent is on the record.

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
