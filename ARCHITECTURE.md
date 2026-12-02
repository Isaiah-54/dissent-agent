# Dissent — architecture

## Problem

Every crypto agent agrees with you. Models are trained to be agreeable, and every token tool is a cheerleader: screeners, "why did it move" explainers, due-diligence memos that end in "do your own research". Nobody builds the agent whose job is to argue against your trade — with live numbers, not vibes — and then do something about it when the facts move.

## Design

One agent, one job, one loop: **investigate → verdict → watch → act → publish.**

### 1. Investigate — five bear-case pillars

Given a token mint (or ticker), the agent pulls:

- **Price and volume** — OHLCV history, 24h/7d/30d moves, volume vs liquidity (turnover above 10x pool liquidity is a warning sign).
- **Liquidity and exit** — pool depth, the real cost of getting out: what selling $1,000 / $10,000 actually returns after slippage (constant-product math on live reserves).
- **Holders** — top-10 share, dev/insider holdings, holder growth and churn, new vs repeat buyers.
- **Security** — mint and freeze authority, honeypot/sell-tax checks, contract verification, look-alike mints.
- **Comparables** — same-category tokens: where this one sits on liquidity, holders and volume, and what the category did when tokens like it failed.

All from the CoinGecko Pro API (onchain endpoints + coin endpoints) and onchain reads. No invented figures: if a number cannot be sourced, the agent says so.

### 2. Verdict — the citation rule

Borrowed from the Builder Kit's market-agent recipe and made stricter: **every figure in the verdict links to the CoinGecko call it came from.** The verdict is three ranked risks plus the single fact that would most damage the thesis, each with its number, its source, and what to watch. The agent also states what it could not verify.

**Exit score (0–100): how easily you can leave.** A single number for the whole verdict, so even a clean pass says something. It is Dissent's judgment, not a market fact. No Jupiter route to sell at all scores 0 ("No way out"). Otherwise start at 100 and subtract: the $10,000 exit shortfall costs 4 points per percent, capped at 40; 24h turnover above 10x liquidity costs 15, above 5x costs 8; top-10 holders above 50% costs 15, above 30% costs 8; liquidity below $10,000 costs 20, below $100,000 costs 10. Clamped to 0–100. Labels: 80+ "Easy to leave", 60+ "Leaving costs a little", 40+ "Leaving costs you", 20+ "Hard to leave", below 20 "Almost no way out". A missing figure never moves the score: a null liquidity is not thin liquidity, and a missing pillar is listed under what could not be verified. The score also carries its **parts**, the deductions that built it, so the verdict page shows the working. Presented to users as **Bear strength, the exit score inverted (100 minus the exit score)**: 100 is the strongest case against holding, 0 is no case at all, and the portfolio ranks by it, strongest first. The inversion is deliberate: an earlier version showed the exit score number under the "Bear strength" name, which read backwards. History stats (30 day change, drawdown, daily volatility) are pure arithmetic on the close series the OHLCV call already returned, no new call. For speed the three independent calls (token, pools, holders) run in parallel and the two Jupiter quotes run in parallel, so a single investigation is the slowest call, not the sum: about 6 seconds on the slow dev data path, faster on Pro.

**The adversarial memo.** The verdict is written as a memo, not a risk list: one paragraph makes the case against holding (the top risk written as a sentence, or the best available case when nothing fired), then the key numbers, then the three facts that would kill the bear case. When no risk fires, the verdict does not say "no sourced risk fired" as its main outcome. Instead `bestCaseFor` returns the sourced facts nearest to a risk line (top 10 share, turnover, exit shortfall, 30 day move, thin liquidity), strongest first, up to three; if nothing is near a line, the verdict says plainly that current data does not support a strong bear case. The portfolio page ranks holdings by bear strength and expands the top three into full memos.

### 3. Watch — triggers from the verdict

The agent turns its own verdict into triggers: top holder sells more than X, pool liquidity falls Y%, 24h volume drops below Z, a new mint authority appears. It polls on a schedule and keeps state, so a trigger firing is a fact, not a feeling.

### 4. Act — two modes, staged

- **Core (default): alert + Blink.** A trigger fires → the user gets an alert and a Solana Blink that derisks in one click (swap to USDC via Jupiter). The move stays in the user's hands.
- **Armed (second milestone): auto-derisk.** Under a policy the user sets in advance (max % of position per trigger, max per day, only on devnet with play money for the demo), the agent executes the Jupiter swap itself when a trigger fires. Every auto-action is logged with the trigger, the quote, and the transaction.

### 5. Publish — the verdict on the record

Each investigation publishes a shareable verdict note: the token, the three risks, the numbers, the sources, and what happened next (did a trigger fire?). The record is the moat: an agent that keeps score on its own calls.

## Stack

- **Node 22**, zero-dependency core where possible (same discipline as the Kit's runner).
- **CoinGecko Pro API** via REST (base `https://pro-api.coingecko.com/api/v3`, header `x-cg-pro-api-key`). Free keyless MCP server for development only.
- **Reasoning: Google Gemini free tier** (AI Studio key, Isaiah's own Google account) — the model only writes up the verdict from structured numbers; it never invents figures. Implemented in `src/agent/prose.js`: it calls `generateContent` on `gemini-2.5-flash` (override with `GEMINI_MODEL`), key in the `x-goog-api-key` header from `GEMINI_API_KEY`. The prompt carries the live figures, the bear strength and its parts, the risks and the three kill facts, and forbids inventing any number; the reply is cleaned (no dashes, cut at a sentence end) and replaces `caseAgainst` only when the call succeeds. The handler wires it into `/investigate` and into the portfolio's top 3 memos in parallel. No key, or any failure, keeps the structured verdict: the model is a voice, never a dependency. Dissent uses no NEAR AI and no credential from the NEAR projects: it is a different project with its own keys (CoinGecko Analyst + Gemini). (Changed 1 Dec 2026 on Isaiah's question — NEAR AI is not needed.)
- **Solana:** the site is read-only, no wallet connection and no signing: the user pastes a wallet address and Dissent reads public token accounts through Solana RPC. The wallet connects only inside the Solana Action/Blink, where the user signs the derisk themselves. Jupiter quote + swap for armed mode (devnet).
- **Web UI:** one shared request handler (`src/web/handler.js`) drives both the local zero-dep server (`src/server.js`) and the Vercel serverless entry (`api/app.js`, rewrites in `vercel.json`). Vercel rewrites invoke the function at /api/app, so each rewrite carries the original path as `?__path=...` and the handler routes from that (a plain rewrite 404s every route except / — found live 1 Dec 2026 ~23:09 WAT). Pages are rendered by `src/web/pages.js` — an editorial light design, mobile-first (390px, no sideways scroll), multi page (Home, How it works, verdict pages) with a site header and dark footer on every page and a warm gradient background, and a "How it works" page presenting the loop in plain language. The verdict page renders the structured verdict as figure cards, exit returns, risks, the three facts, sources and a derisk action — never a raw text dump. The landing form shows a loading state while the investigation runs. All visible copy carries no hyphens or dashes (numbers read "up/down 28%", "Gain 0.12%"); timestamps read "1 Dec 2026, 21:46 UTC". All Blink/Jupiter/Solana-RPC calls retry network failures, 429s and 5xx with backoff (`src/solana/http.js`) and return plain user-facing errors — raw internals are never surfaced.

## Demo story (3 minutes)

"I am about to buy this token. Dissent says no — here are the three reasons, each with its number and its source. I buy anyway, small. Two days later a top holder sells, the trigger fires, and Dissent derisks half to USDC in one click. Here is the verdict, here is the trigger, here is the transaction."

## Deliberately not built

- No RWA premium layer (the Trading track's own prompt, already shipped live by others; its numbers are too small to matter in a bear case).
- No multi-track variant (one project, one track — a thinner copy in a second track risks disqualification).
- No price predictions, no buy recommendations. The agent argues one side only.

## Open items

- CoinGecko Analyst key: CLAIMED and VERIFIED live 1 Dec 2026 ~21:48 WAT — /ping returns '(V3) To the Moon!' and the BONK token read returns full Pro data. The client has a helper transport (COINGECKO_VIA_HELPER=<path to coingecko-call.py>) so the key stays in the vault (custom.coingecko connector) and never enters the process env. The first saved value 401'd ('API Key Missing'); the re-entered value works.
- Demo wallet: fresh devnet wallet, play money only, for the armed mode.
- Repo: https://github.com/Isaiah-54/dissent-agent — push approved 1 Dec 2026 ~22:20 WAT.

## Verified live (1 Dec 2026 evening)

- CoinGecko client + dissent engine + Jupiter exit quotes run end to end on BONK: price $0.00000218, market cap $191.6M, 24h volume $901k, liquidity $1.39M, turnover 0.65x, 30d +27.9%; a $1,000 sell returns $995.40 and a $10,000 sell $9,915.19 (Lite API quotes). Risks correctly empty for BONK. Re-run on LIVE PRO data 1 Dec 2026 ~21:49 WAT (helper transport): same figures, no risks, no unverified items.
- NEAR AI helper verified working (`models` returns the catalog) but NOT used in Dissent — the reasoning layer is Gemini free tier (see Reasoning above); the helper stays out of this project.
- Top-holders endpoint VERIFIED on Pro 1 Dec 2026 ~21:49 WAT: returns {data:{attributes:{holders:[{rank,address,label,amount,percentage,value}]}}} — top 2 BONK holders ~19.9% combined; the engine's parser was fixed to accept this shape (it previously expected a bare array and reported 'could not verify').
- VM quirks found: the egress proxy drops sockets intermittently — the client retries 3x with backoff and sends `Connection: close`. Jupiter v6 quote API is unreachable from this VM; the Lite API (`lite-api.jup.ag/swap/v1/quote`) works and is now the quote path.
- Risk path proven on a thin fresh token (NFA, $1,366 pool liquidity): the engine fired "No way out right now — no route to sell" from Jupiter's NO_ROUTES_FOUND, and falls back to deepest-pool figures when the token endpoint returns nulls. Watch triggers unit-tested (PASS) and the loop live-tested on BONK twice (snapshot saved, no false triggers). Verdict renderer is plain text with sources, no model needed.
- Blink + publish verified 1 Dec 2026 ~21:24 WAT: Action GET returns the correct Blink JSON; quote $1 BONK → USDC $0.996 and the swap transaction builds live (560 chars base64, ready to sign); server landing + investigate + verdict + Blink routes all 200. Caveats: the Blink POST balance-read path is untested (needs a funded wallet); alerts are stdout-only until a webhook is wired.
- Armed mode built 1 Dec 2026 ~21:28 WAT: policy.json (enabled false, max 50% per trigger, max $100/day, devnet only), executor with hard guards — disabled policy refuses, mainnet policy refuses, daily cap enforced, every execution logged. web3.js pinned to 1.98.0 (v3 changed the Keypair API). Demo wallet created: EHzvkJmwNDusM5ewKoLh5LB3Q6suJkgHijeu7Fcg8twx (key in agent-wallet.json, chmod 600). Signing proven 1 Dec 2026 ~21:33 WAT (transfer built, signatures verify, 215 bytes). LIVE SEND PROVEN 1 Dec 2026 ~21:42 WAT: Isaiah funded the wallet with 5 devnet SOL from faucet.solana.com; the test sent 0.01 SOL and it FINALIZED on devnet (signature 5wQKYE1f6Cpx2LtijTrVMSqaa9DkGeiHtUeQqwG8wvsZY7XuPrsP493uDhRDjrqXBknb5RiP3iTF87gBS1pKkf9b, balance after 4.989995 SOL). The web3.js confirmTransaction call itself timed out on the flaky proxy, but the chain read shows finalized/Ok — always verify by chain read. Known limit: Jupiter is mainnet-only, so a devnet derisk swap cannot execute through Jupiter; the demo derisk runs on devnet with the live quote and a signed devnet transaction (paper-trade execution, which the track brief allows).
- Submission prep 1 Dec 2026 ~22:05 WAT: demo server re-verified live (landing 200, derisk GET 200); fresh Pro verdict published (verdicts/bonk-2026-12-01T21-04-25.md — BONK $191.6M mcap, $1.39M liquidity, no risks, no unverified items, 7 cited calls); screenshots taken with headless Chrome and embedded in README (docs/screenshots/01-landing.png, 02-verdict-bonk.png). The /verdict/ route appends .md itself — link without the extension. scripts/make-verdict.mjs publishes a fresh verdict from the CLI. Still open: public deploy (the submission needs a live public app — Vercel account is Christian's, so the host needs Isaiah's call), the ≤3-min demo video, and the Superteam Earn submission itself. GitHub repo created as Isaiah-54/dissent-agent, first push 1 Dec 2026 ~22:20 WAT.
- Frontend rebuild 1 Dec 2026 ~22:40 WAT (Isaiah: the site must not look like the first screenshots — professional redesign): new editorial design in `src/web/pages.js`, shared handler for local + Vercel (`src/web/handler.js`, `api/app.js`, `vercel.json`), "How it works" section on the landing page, structured verdict pages, loading state, real icon (embedded as base64 in `src/web/icon.js`, served at /icon.png and /favicon.ico — the snapshot push cannot carry the binary `public/icon.png`). All four defects from the 22:35 WAT frontend test fixed: Blink POST retries 429/5xx/network failures with backoff and returns plain errors (5/5 identical POSTs now succeed, was ~40%); verdict page wraps at 390px (was 703px wide); landing input fits 390px (was 8px overflow); icon no longer 404s. Re-test 1 Dec 2026 ~22:46 WAT: 13/14 browser checks pass at 1280px and 390px (landing → BONK investigate in ~7s → verdict figures match the fresh verdict file exactly → Blink GET valid → 5/5 POSTs → clean 400s for unfunded/malformed/invalid), plus 5/5 new retry unit tests. The one "fail" is a test-driver probe artefact — the loading state itself was verified separately (button disabled, "Investigating…", status visible). Top-10 holder share is rounded to 2 decimals (was showing a float artefact, 40.577600000000004%). Vercel-ready: `COINGECKO_API_KEY` must be set in the Vercel project settings; the vault helper transport does not exist there, so the env-key path was verified (dummy key reaches Pro and 401s, as expected). Note: the demo video v1 (finished 22:30 WAT) shows the OLD unstyled pages and needs a re-record after this redesign. Still open: Isaiah deploys on Vercel under canyahale, the video re-record, and the Superteam Earn submission itself.
- Routing + redesign 1 Dec 2026 ~23:20 WAT (live site 404d every route except / after the first deploy): Vercel rewrites now carry the original path as `?__path=...`; site is multi page (Home, How it works, verdict pages); warm gradient background, site header and dark footer on every page; all visible copy carries no hyphens or dashes (numbers show as "up/down 28%", "Gain 0.12%"); human timestamps ("1 Dec 2026, 21:46 UTC"). Verified in a real browser locally (landing, How it works, BONK verdict at 1280px and 390px) and by the cloud browser against the live site (which still runs the old code until redeploy).
