// Dissent web server — zero dependencies, plain node:http.
//   node src/server.js [port]
// Routes:
//   GET  /                                  landing: paste a mint, get a verdict
//   GET  /verdict/<file>                    a published verdict (markdown)
//   GET  /api/actions/derisk?mint=&pct=    Blink action metadata
//   POST /api/actions/derisk?mint=&pct=    Blink action: returns the swap tx
// The POST handler reads price/decimals from the watch snapshot
// (state/<mint>.json) when one exists, so the message can show the dollar
// value. The server never holds a key and never signs anything.
import { createServer } from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { buildActionGet, buildDeriskTx } from "./solana/blink.js";
import { createClient } from "./coingecko/client.js";
import { investigate } from "./agent/dissent.js";
import { renderVerdict } from "./agent/verdict.js";
import { publishVerdict } from "./agent/publish.js";

const PORT = Number(process.argv[2] || process.env.PORT || 3000);
const RPC_URL = process.env.SOLANA_RPC || "https://api.mainnet-beta.solana.com";
const DEV = process.env.DISSENT_DEV === "1";

async function getClient() {
  if (DEV) {
    const { devClient } = await import("../test/dev-client.mjs");
    return devClient;
  }
  return createClient();
}

function baseUrl(req) {
  const host = req.headers.host || `localhost:${PORT}`;
  return `http://${host}`;
}

function send(res, code, body, type = "application/json") {
  res.writeHead(code, { "content-type": type });
  res.end(body);
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, baseUrl(req));
  try {
    if (url.pathname === "/" && req.method === "GET") {
      return send(
        res,
        200,
        `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Dissent</title></head><body style="font-family:system-ui;max-width:640px;margin:40px auto;padding:0 16px"><h1>Dissent</h1><p>You say you are buying a token. Dissent builds the strongest bear case against it — with live numbers — then watches and acts.</p><form method="get" action="/investigate"><input name="mint" placeholder="Solana token mint" style="width:100%;padding:10px" required><button style="margin-top:10px;padding:10px 16px">Argue against it</button></form></body></html>`,
        "text/html"
      );
    }

    if (url.pathname === "/investigate" && req.method === "GET") {
      const mint = url.searchParams.get("mint");
      if (!mint) return send(res, 400, JSON.stringify({ error: "missing mint" }));
      const verdict = await investigate(await getClient(), mint);
      const pub = publishVerdict(verdict);
      return send(res, 200, `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Dissent verdict</title></head><body style="font-family:system-ui;max-width:640px;margin:40px auto;padding:0 16px"><pre style="white-space:pre-wrap">${renderVerdict(verdict).replace(/</g, "&lt;")}</pre><p><a href="${pub.url}">Shareable verdict: ${pub.url}</a></p></body></html>`, "text/html");
    }

    if (url.pathname.startsWith("/verdict/") && req.method === "GET") {
      const file = url.pathname.slice("/verdict/".length).replace(/[^a-zA-Z0-9._-]/g, "");
      const path = `verdicts/${file}.md`;
      if (!existsSync(path)) return send(res, 404, JSON.stringify({ error: "not found" }));
      return send(res, 200, `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Dissent verdict</title></head><body style="font-family:system-ui;max-width:640px;margin:40px auto;padding:0 16px"><pre style="white-space:pre-wrap">${readFileSync(path, "utf8").replace(/</g, "&lt;")}</pre></body></html>`, "text/html");
    }

    if (url.pathname === "/api/actions/derisk") {
      const mint = url.searchParams.get("mint");
      const pct = Number(url.searchParams.get("pct") || 50);
      if (!mint) return send(res, 400, JSON.stringify({ error: "missing mint" }));
      if (req.method === "GET") {
        return send(res, 200, JSON.stringify(buildActionGet({ mint, pct, baseUrl: baseUrl(req) })));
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
          const snap = existsSync(`state/${mint}.json`)
            ? JSON.parse(readFileSync(`state/${mint}.json`, "utf8"))
            : {};
          const result = await buildDeriskTx({
            mint,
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

    return send(res, 404, JSON.stringify({ error: "not found" }));
  } catch (e) {
    return send(res, 500, JSON.stringify({ error: String(e).slice(0, 200) }));
  }
});

server.listen(PORT, () => console.log(`Dissent server on http://localhost:${PORT}${DEV ? " (dev data)" : ""}`));
