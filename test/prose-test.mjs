// Unit tests for the model voice: Gemini rewrites the structured
// verdict's case against holding. No network: the fetch is injected.
// Run: node --test test/prose-test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { buildPrompt, proseCaseAgainst } from "../src/agent/prose.js";

// BONK-like structured verdict, as investigate() returns it.
const verdict = {
  mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
  ok: true,
  figures: {
    name: "Bonk",
    symbol: "BONK",
    priceUsd: 0.00000216,
    marketCapUsd: 190000000,
    liquidityUsd: 1390000,
    volume24hUsd: 8900000,
    top10SharePct: 40.57,
    turnover24h: 6.4,
    change30dPct: 27.9,
    drawdown30dPct: 7.62,
    exit: [
      { sizeUsd: 1000, receivedUsd: 997, shortfallPct: 0.3 },
      { sizeUsd: 5000, receivedUsd: 4960, shortfallPct: 0.8 },
      { sizeUsd: 10000, receivedUsd: 9910, shortfallPct: 0.9 },
    ],
  },
  risks: [],
  bestCase: ["The top 10 holders own 40.57% of the supply."],
  facts: ["The top 10 holders rise above 50%.", "Selling $10,000 loses more than 5%.", "24h volume rises above 10 times liquidity."],
  bearStrength: { score: 10, label: "Easy to leave", parts: [{ label: "Exit cost", points: 3.6 }, { label: "Volume above liquidity", points: 8 }] },
  caseAgainst: "The top 10 holders own 40.57% of the supply.",
};

function withKey(key, fn) {
  const prev = process.env.GEMINI_API_KEY;
  if (key === undefined) delete process.env.GEMINI_API_KEY;
  else process.env.GEMINI_API_KEY = key;
  return fn().finally(() => {
    if (prev === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prev;
  });
}

test("no key means no call and no prose", async () => {
  let called = false;
  const fetchFn = async () => {
    called = true;
    return { ok: true, json: async () => ({}) };
  };
  await withKey(undefined, async () => {
    assert.equal(await proseCaseAgainst(verdict, { fetchFn }), null);
  });
  assert.equal(called, false);
});

test("success returns the model's paragraph, keyed by header", async () => {
  let seenUrl = "";
  let seenOpts = null;
  const fetchFn = async (url, opts) => {
    seenUrl = url;
    seenOpts = opts;
    return {
      ok: true,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: "Bonk is easy to leave, but the top 10 holders own 40.57% of supply." }] } }],
      }),
    };
  };
  await withKey("test-key", async () => {
    const prose = await proseCaseAgainst(verdict, { fetchFn });
    assert.equal(prose.text, "Bonk is easy to leave, but the top 10 holders own 40.57% of supply.");
    assert.equal(prose.model, "gemini-2.5-flash");
  });
  assert.ok(seenUrl.includes("gemini-2.5-flash"), seenUrl);
  assert.ok(seenUrl.includes("generateContent"), seenUrl);
  assert.equal(seenOpts.headers["x-goog-api-key"], "test-key");
  const prompt = JSON.parse(seenOpts.body).contents[0].parts[0].text;
  assert.ok(prompt.includes("190000000"), prompt);
  assert.ok(prompt.includes("40.57"), prompt);
  assert.ok(prompt.includes("Bear strength: 10"), prompt);
  assert.ok(prompt.includes("Never invent a figure"), prompt);
});

test("a failed call, an empty reply and a thrown fetch all fall back to null", async () => {
  const failFetch = async () => ({ ok: false, status: 401, json: async () => ({}) });
  const emptyFetch = async () => ({ ok: true, json: async () => ({ candidates: [] }) });
  const throwFetch = async () => {
    throw new Error("socket hang up");
  };
  await withKey("test-key", async () => {
    assert.equal(await proseCaseAgainst(verdict, { fetchFn: failFetch }), null);
    assert.equal(await proseCaseAgainst(verdict, { fetchFn: emptyFetch }), null);
    assert.equal(await proseCaseAgainst(verdict, { fetchFn: throwFetch }), null);
  });
});

test("dashes are cleaned and long replies are cut at a sentence end", async () => {
  const dashFetch = async () => ({
    ok: true,
    json: async () => ({
      candidates: [{ content: { parts: [{ text: "Selling $10,000 loses 0.9% — and the pool is thin - watch it." }] } }],
    }),
  });
  const longFetch = async () => ({
    ok: true,
    json: async () => ({
      candidates: [{ content: { parts: [{ text: "Sentence one. ".repeat(200) }] } }],
    }),
  });
  await withKey("test-key", async () => {
    const dashed = await proseCaseAgainst(verdict, { fetchFn: dashFetch });
    assert.ok(!dashed.text.includes("—"), dashed.text);
    assert.ok(!dashed.text.includes(" - "), dashed.text);
    const long = await proseCaseAgainst(verdict, { fetchFn: longFetch });
    assert.ok(long.text.length <= 1500, String(long.text.length));
    assert.ok(long.text.endsWith("."), long.text.slice(-20));
  });
});
