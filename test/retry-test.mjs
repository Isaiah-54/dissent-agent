// Retry + clean-error tests for the Blink/Jupiter paths.
// All servers are local — no external network, no real money, nothing signed.
// Run: node --test test/retry-test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { buildSwapTx } from "../src/solana/jupiter.js";
import { getTokenBalance, buildDeriskTx } from "../src/solana/blink.js";

const BONK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
const SYSTEM_PROGRAM = "11111111111111111111111111111111";

function serve(handler) {
  const server = createServer(handler);
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({ server, url: `http://127.0.0.1:${port}` });
    });
  });
}

test("buildSwapTx retries a 429 and then succeeds", async () => {
  let calls = 0;
  const { server, url } = await serve((req, res) => {
    calls++;
    if (calls <= 2) {
      res.writeHead(429, { "content-type": "application/json", "retry-after": "0" });
      res.end(JSON.stringify({ error: "too many requests" }));
      return;
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ swapTransaction: "AAAA", lastValidBlockHeight: 1 }));
  });
  try {
    const out = await buildSwapTx({ quoteResponse: {}, userPublicKey: SYSTEM_PROGRAM, swapBase: url });
    assert.equal(out.ok, true);
    assert.equal(out.swapTransaction, "AAAA");
    assert.equal(calls, 3);
  } finally {
    server.close();
  }
});

test("buildSwapTx gives up cleanly after repeated 429s", async () => {
  let calls = 0;
  const { server, url } = await serve((req, res) => {
    calls++;
    res.writeHead(429, { "content-type": "application/json", "retry-after": "0" });
    res.end(JSON.stringify({ error: "too many requests" }));
  });
  try {
    const out = await buildSwapTx({ quoteResponse: {}, userPublicKey: SYSTEM_PROGRAM, swapBase: url });
    assert.equal(out.ok, false);
    assert.equal(out.status, 429);
    assert.match(out.error, /busy|rate limited/i);
    assert.doesNotMatch(out.error, /TypeError|fetch failed|stack/i);
    assert.equal(calls, 3);
  } finally {
    server.close();
  }
});

test("getTokenBalance retries 500s and then succeeds", async () => {
  let calls = 0;
  const { server, url } = await serve((req, res) => {
    calls++;
    if (calls <= 2) {
      res.writeHead(500);
      res.end("boom");
      return;
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(
      JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        result: {
          value: [
            { account: { data: { parsed: { info: { tokenAmount: { amount: "6406979283" } } } } } },
          ],
        },
      })
    );
  });
  try {
    const bal = await getTokenBalance({ rpcUrl: url, owner: SYSTEM_PROGRAM, mint: BONK });
    assert.equal(bal, 6406979283n);
    assert.equal(calls, 3);
  } finally {
    server.close();
  }
});

test("buildDeriskTx with an unreachable RPC returns a clean user-facing error", async () => {
  const out = await buildDeriskTx({
    mint: BONK,
    pct: 50,
    userPublicKey: SYSTEM_PROGRAM,
    rpcUrl: "http://127.0.0.1:9", // closed port — connection refused
  });
  assert.ok(out.error);
  assert.doesNotMatch(out.error, /TypeError|fetch failed|ECONNREFUSED|stack/i);
  assert.match(out.error, /balance|try again/i);
});

test("buildDeriskTx maps an invalid wallet address to a plain sentence", async () => {
  const { server, url } = await serve((req, res) => {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: 1, error: { code: -32602, message: "Invalid param: Invalid" } }));
  });
  try {
    const out = await buildDeriskTx({ mint: BONK, pct: 50, userPublicKey: "not-a-key", rpcUrl: url });
    assert.equal(out.error, "That wallet address does not look valid.");
  } finally {
    server.close();
  }
});
