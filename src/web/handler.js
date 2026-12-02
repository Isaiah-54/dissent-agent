// Dissent request handler — shared by the local dev server (src/server.js)
// and the Vercel serverless entry (api/app.js). Both give it a Node-style
// (req, res); it answers with HTML pages for browsers and JSON for the
// Blink API routes.
//
// Routes:
//   GET  /                                  landing
//   GET  /investigate?mint=                 run the investigation, show the verdict
//        mint is a Solana mint address or a ticker (e.g. BONK); an optional
//        size= USD amount adds a "your amount" exit quote.
//   GET  /portfolio?address=                rank a wallet's holdings by bear strength
//        address is a Solana wallet address (read-only, no connection).
//   GET  /track-record                     the watch record: verdicts then vs now
//   GET  /api/watch                        run the autonomous watch (throttled)
//   GET  /verdict/<file>                    a published verdict
//   GET  /icon.png  |  /favicon.ico         the Dissent mark
//   GET  /api/actions/derisk?mint=&pct=    Blink action metadata
//   POST /api/actions/derisk?mint=&pct=    Blink action: returns the swap tx
// The server never holds a key and never signs anything.
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildActionGet, buildDeriskTx } from "../solana/blink.js";
import { createClient } from "../coingecko/client.js";
import { investigate } from "../agent/dissent.js";
import { proseCaseAgainst } from "../agent/prose.js";
import { resolveInput, looksLikeMint } from "../agent/resolve.js";
import { investigatePortfolio } from "../agent/portfolio.js";
import { publishVerdict } from "../agent/publish.js";
import { getStore, readLastRun, readWatchEntry, readWatchList, writeWatchList } from "../agent/store.js";
import { runWatch, watchVerdict } from "../watch/run.js";
import { landingPage, howItWorksPage, verdictPage, verdictTextPage, portfolioPage, trackRecordPage, errorPage } from "./pages.js";
import { iconBuffer } from "./icon.js";

const RPC_URL = process.env.SOLANA_RPC || "https://api.mainnet-beta.solana.com";
const DEV = process.env.DISSENT_DEV === "1";

// Project root: the working directory when run locally; the module's own
// location as a fallback (Vercel bundles preserve relative paths).
function rootDir() {
  if (existsSync(path.join(process.cwd(), "package.json"))) return process.cwd();
  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
}

// The Dissent mark is embedded in code (src/web/icon.js, base64) so the
// icon ships with the text-only push and works on Vercel without a file.
function iconBytes() {
  return iconBuffer();
}

async function getClient() {
  if (DEV) {
    const { devClient } = await import("../coingecko/dev-client.mjs");
    return devClient;
  }
  return createClient();
}

function baseUrl(req) {
  const host = req.headers.host || "localhost";
  const proto = req.headers["x-forwarded-proto"] || "http";
  return `${proto}://${host}`;
}

function send(res, code, body, type = "application/json") {
  res.writeHead(code, { "content-type": type });
  res.end(body);
}

function sendHtml(res, code, html) {
  send(res, code, html, "text/html; charset=utf-8");
}

// Model voice: when a Gemini key is set, the memo paragraph is rewritten
// by the model from the structured numbers. Any failure keeps the
// structured caseAgainst, so the verdict always ships.
async function withProse(verdict) {
  if (!process.env.GEMINI_API_KEY) return;
  try {
    const prose = await proseCaseAgainst(verdict);
    if (prose?.text) verdict.caseAgainst = prose.text;
  } catch {
    // Structured verdict ships; a model failure is silent.
  }
}

export async function handleRequest(req, res) {
  const url = new URL(req.url, baseUrl(req));
  // Routing: Vercel rewrites invoke the function at /api/app, so the
  // original path arrives in the __path query param (see vercel.json).
  // Locally there is no rewrite, so the path is req.url itself. A bare
  // /api/app (a direct visit, or a rewrite that lost its param) shows the
  // landing page, never a bare JSON error.
  const routed = url.searchParams.get("__path");
  let pathname = routed ? new URL(routed, baseUrl(req)).pathname : url.pathname;
  if (pathname === "/api/app") pathname = "/";
  try {
    if (pathname === "/" && req.method === "GET") {
      // The homepage live sections read the watch store: the latest
      // verdict, the track record summary and the last watch run. A
      // missing store renders honest empty states, never fake data.
      let live = {};
      try {
        const store = getStore();
        const list = await readWatchList(store);
        const entries = [];
        for (const mint of list.slice(0, 3)) {
          const entry = await readWatchEntry(store, mint);
          if (entry) entries.push(entry);
        }
        live = { latest: entries[0] ?? null, entries, lastRun: await readLastRun(store) };
      } catch {
        live = {};
      }
      return sendHtml(res, 200, landingPage(live));
    }

    if (pathname === "/how-it-works" && req.method === "GET") {
      return sendHtml(res, 200, howItWorksPage());
    }

    if (pathname === "/icon.png" || pathname === "/favicon.ico") {
      if (req.method !== "GET") return send(res, 404, JSON.stringify({ error: "not found" }));
      const icon = iconBytes();
      if (!icon) return send(res, 404, JSON.stringify({ error: "not found" }));
      return send(res, 200, icon, "image/png");
    }

    if (pathname === "/investigate" && req.method === "GET") {
      const input = url.searchParams.get("mint");
      if (!input) return sendHtml(res, 400, errorPage(400, "No token given", "Paste a Solana token mint or ticker on the home page and Dissent will argue against buying it."));
      const client = await getClient();
      let resolved;
      try {
        resolved = await resolveInput(client, input);
      } catch (e) {
        if (e.code === "NOT_FOUND") {
          return sendHtml(res, 400, errorPage(400, "Token not found", `${e.message} Try the mint address instead.`));
        }
        if (e.code === "SEARCH_FAILED") {
          return sendHtml(res, 500, errorPage(500, "Search failed", `${e.message}`));
        }
        throw e;
      }
      const mint = resolved.mint;
      const sizeParam = url.searchParams.get("size");
      const sizeUsd = sizeParam ? Number(sizeParam) : undefined;
      const verdict = await investigate(client, mint, { sizeUsd });
      if (!verdict.ok) {
        if (verdict.code === "NOT_A_TOKEN") {
          return sendHtml(res, 400, errorPage(400, "Not a token", verdict.error));
        }
        return sendHtml(res, 500, errorPage(500, "Investigation failed", verdict.error || "The investigation could not run. Please try again."));
      }
      if (resolved.resolvedFrom) {
        verdict.resolvedFrom = resolved.resolvedFrom;
        verdict.resolvedName = resolved.resolvedName;
        if (resolved.citations?.length) verdict.calls = [...resolved.citations, ...verdict.calls];
      }
      await withProse(verdict);
      const pub = publishVerdict(verdict);
      // The verdict becomes a watch entry: its facts are the monitoring
      // rules, and the watch investigates this mint again on a schedule.
      // Best-effort only — a store failure never breaks the verdict.
      let watch = null;
      try {
        const store = getStore();
        await watchVerdict(verdict, store);
        const list = await readWatchList(store);
        await writeWatchList(store, [mint, ...list.filter((m) => m !== mint)]);
        watch = await readWatchEntry(store, mint);
      } catch {
        // No store, no watch. The verdict still ships.
      }
      const blink = buildActionGet({
        mint,
        symbol: verdict.figures?.symbol,
        pct: 50,
        baseUrl: baseUrl(req),
      });
      return sendHtml(res, 200, verdictPage(verdict, { shareUrl: pub.url, blink, watch }));
    }

    if (pathname === "/portfolio" && req.method === "GET") {
      const address = (url.searchParams.get("address") ?? "").trim();
      if (!address || !looksLikeMint(address)) {
        return sendHtml(res, 400, errorPage(400, "No wallet given", "Paste a Solana wallet address on the home page and Dissent will rank its holdings."));
      }
      let result;
      try {
        result = await investigatePortfolio(await getClient(), address);
      } catch (e) {
        return sendHtml(res, 500, errorPage(500, "Portfolio check failed", `Dissent could not read this wallet: ${String(e?.message ?? e).slice(0, 200)}`));
      }
      // Model voice for the top 3 memos only, in parallel, so the extra
      // calls cost one model round trip, not three.
      if (process.env.GEMINI_API_KEY) {
        const top3 = result.investigated.filter((h) => h.verdict?.ok).slice(0, 3);
        await Promise.all(top3.map((h) => withProse(h.verdict)));
      }
      return sendHtml(res, 200, portfolioPage(address, result));
    }

    if (pathname.startsWith("/verdict/") && req.method === "GET") {
      const file = pathname.slice("/verdict/".length).replace(/[^a-zA-Z0-9._-]/g, "");
      const root = rootDir();
      const jsonPath = path.join(root, "verdicts", `${file}.json`);
      const mdPath = path.join(root, "verdicts", `${file}.md`);
      if (existsSync(jsonPath)) {
        const verdict = JSON.parse(readFileSync(jsonPath, "utf8"));
        const blink = buildActionGet({
          mint: verdict.mint,
          symbol: verdict.figures?.symbol,
          pct: 50,
          baseUrl: baseUrl(req),
        });
        let watch = null;
        try {
          watch = await readWatchEntry(getStore(), verdict.mint);
        } catch {
          // No store, no watch history. The verdict still ships.
        }
        return sendHtml(res, 200, verdictPage(verdict, { shareUrl: `/verdict/${file}`, blink, watch }));
      }
      if (existsSync(mdPath)) {
        return sendHtml(res, 200, verdictTextPage(readFileSync(mdPath, "utf8")));
      }
      return sendHtml(res, 404, errorPage(404, "Verdict not found", "That verdict does not exist, or it was published on another deployment. Run a fresh investigation from the home page."));
    }

    if (pathname === "/track-record" && req.method === "GET") {
      const store = getStore();
      const list = await readWatchList(store);
      const entries = [];
      for (const mint of list) {
        const entry = await readWatchEntry(store, mint);
        if (entry) entries.push(entry);
      }
      const lastRun = await readLastRun(store);
      return sendHtml(res, 200, trackRecordPage(entries, lastRun));
    }

    if (pathname === "/api/watch" && req.method === "GET") {
      const summary = await runWatch(await getClient(), getStore());
      return send(res, 200, JSON.stringify(summary));
    }

    if (pathname === "/api/actions/derisk") {
      const mint = url.searchParams.get("mint");
      const pct = Number(url.searchParams.get("pct") || 50);
      if (!mint) return send(res, 400, JSON.stringify({ error: "missing mint" }));
      if (req.method === "GET") {
        // The Action title shows the token name, not a truncated mint.
        // One CoinGecko lookup, best-effort: a failure falls back to
        // the truncated mint, exactly as before.
        let symbol;
        try {
          const tok = await (await getClient()).token(mint);
          symbol = tok?.data?.data?.attributes?.symbol;
        } catch {
          symbol = undefined;
        }
        return send(res, 200, JSON.stringify(buildActionGet({ mint, symbol, pct, baseUrl: baseUrl(req) })));
      }
      if (req.method === "POST") {
        let body = "";
        req.on("data", (c) => (body += c));
        req.on("end", async () => {
          let account;
          try {
            account = JSON.parse(body || "{}").account;
          } catch {
            return send(res, 400, JSON.stringify({ error: "bad json" }));
          }
          const snapPath = path.join(rootDir(), "state", `${mint}.json`);
          const snap = existsSync(snapPath) ? JSON.parse(readFileSync(snapPath, "utf8")) : {};
          const result = await buildDeriskTx({
            mint,
            symbol: url.searchParams.get("symbol") || undefined,
            pct,
            userPublicKey: account,
            rpcUrl: RPC_URL,
            priceUsd: snap.figures?.priceUsd,
            decimals: snap.figures?.decimals,
          });
          if (result.error) return send(res, 400, JSON.stringify({ error: result.error }));
          return send(res, 200, JSON.stringify({ transaction: result.transaction, message: result.message }));
        });
        return;
      }
    }

    if (pathname.startsWith("/api/")) {
      return send(res, 404, JSON.stringify({ error: "not found" }));
    }
    return sendHtml(res, 404, errorPage(404, "Page not found", "That page does not exist. Start again from the home page."));
  } catch (e) {
    console.error("[dissent] handler error:", String(e).slice(0, 300));
    if (pathname.startsWith("/api/")) {
      return send(res, 500, JSON.stringify({ error: "Something went wrong. Please try again." }));
    }
    return sendHtml(res, 500, errorPage(500, "Something went wrong", "Dissent hit an error. Please try again. If it keeps happening, the live data services may be busy."));
  }
}
