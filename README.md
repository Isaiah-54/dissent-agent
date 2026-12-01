# Dissent

An AI agent for Solana that builds the strongest sourced bear case against a token you are about to buy — then acts on it.

You give it a token. It investigates with live CoinGecko and onchain data, argues against your trade with every figure linked to the data behind it, sets its own watch on the triggers it found, and acts when one fires: alert, a Blink to derisk, and a published verdict. In armed mode it derisks to USDC by itself, inside limits you set, on devnet with play money.

Track: **AI Agents** — Long Tail, CoinGecko API x Superteam, 1–15 Dec 2026.

## The loop

1. **Investigate** — price history, liquidity and exit depth, holder concentration, security flags, category comparables, volume sources. All live CoinGecko data.
2. **Verdict** — the bear case: the three facts that would prove you wrong, each with its number and its source. No number without a citation.
3. **Watch** — the agent sets its own triggers from the verdict (top holder sells, liquidity drops, volume dries up) and keeps watching.
4. **Act** — a trigger fires: alert + a Blink that derisks in one click. Armed mode: the agent derisks itself, within your policy.
5. **Publish** — the verdict goes up as a shareable note, so the dissent is on the record.

## How CoinGecko API is used

Every figure comes from the CoinGecko Pro API (Analyst plan for hackathon builders): onchain token prices and pool OHLCV, pool and token trades, top holders and holder charts, Token Info and security data, categories and comparables, wallet balances and PnL. The agent cites the API call behind every number, the way the Builder Kit's market-agent recipe does.

Data by CoinGecko API.

## How Solana is used

The user connects a Solana wallet. The one-click derisk is a Solana Blink (Action). The armed mode executes a Jupiter swap on devnet. Watches read onchain pool and holder state.

## Setup

```
cp .env.example .env   # add COINGECKO_API_KEY
npm install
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

No other setup is needed. On the Hobby plan, functions are capped at
10 seconds and an investigation usually takes about 7 seconds — if one
times out, just run it again. The demo wallet key and the verdict
history stay local; nothing secret is committed.

## Screenshots

Live demo running on local dev (Pro data, 1 Dec 2026, redesigned frontend):

![Dissent landing — paste a Solana token mint, How it works below](docs/screenshots/01-landing.png)
![Dissent verdict for BONK — live Pro figures, every number cited](docs/screenshots/02-verdict-bonk.png)

## What it is not

Not a premium tracker, not a screener, not a cheerleader agent. It does one job: talk you out of a bad trade, with receipts, and act when the facts move against you.
