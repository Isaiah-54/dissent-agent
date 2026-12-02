// The autonomous loop: one watch run.
//
//   runWatch(client, store, { minIntervalMs })
// - Reads the watch list: every mint Dissent investigated. A verdict
//   becomes a watch entry automatically (watchVerdict, called from
//   /investigate), so the monitoring rules are the verdict's own facts.
// - For each watched mint, investigates fresh and compares against the
//   stored snapshot with evaluateTriggers.
// - A fired trigger, or a bear-strength move of 10 points or more,
//   becomes an alert event, stored on the entry. Every run appends a
//   snapshot to the entry's history, so the track record is a real
//   then-vs-now, not a claim.
// - Self-throttling: if the last run was less than minIntervalMs ago it
//   returns without re-investigating, so a public endpoint anyone can
//   hit cannot burn the CoinGecko quota. A mint that fails to
//   investigate is skipped and never blocks the rest.
// Returns { ran, checked, alerts, at, throttled }.
import { investigate } from "../agent/dissent.js";
import { evaluateTriggers } from "./triggers.js";
import {
  MAX_ALERTS,
  MAX_HISTORY,
  readLastRun,
  readWatchEntry,
  readWatchList,
  writeLastRun,
  writeWatchEntry,
} from "../agent/store.js";

const BEAR_MOVE_POINTS = 10;

function snapshotOf(verdict) {
  const f = verdict.figures || {};
  const exit10k = (f.exit || []).find((e) => e.sizeUsd === 10000);
  return {
    at: new Date().toISOString(),
    bearStrength: verdict.bearStrength?.score ?? null,
    liquidityUsd: f.liquidityUsd ?? null,
    volume24hUsd: f.volume24hUsd ?? null,
    top10SharePct: f.top10SharePct ?? null,
    exit10kShortfall: exit10k?.shortfallPct ?? null,
  };
}

// A verdict becomes a watch entry: its facts are the monitoring rules.
// The entry keeps the figures, the bear strength and the three facts,
// plus a history of snapshots and the alerts that fired.
export async function watchVerdict(verdict, store) {
  if (!verdict?.ok || !verdict.mint) return { ok: false };
  const mint = verdict.mint;
  const prev = (await readWatchEntry(store, mint)) || {};
  const entry = {
    mint,
    name: verdict.figures?.name ?? prev.name ?? null,
    symbol: verdict.figures?.symbol ?? prev.symbol ?? null,
    figures: verdict.figures,
    bearStrength: verdict.bearStrength ?? prev.bearStrength ?? null,
    facts: verdict.facts ?? prev.facts ?? [],
    updatedAt: new Date().toISOString(),
    history: [...(prev.history || []), snapshotOf(verdict)].slice(-MAX_HISTORY),
    alerts: prev.alerts || [],
  };
  const res = await writeWatchEntry(store, entry);
  return { ok: res.ok };
}

export async function runWatch(client, store, { minIntervalMs = 10 * 60 * 1000 } = {}) {
  const now = new Date();
  const lastRun = await readLastRun(store);
  const mints = await readWatchList(store);
  if (lastRun && now - new Date(lastRun) < minIntervalMs) {
    return { ran: false, throttled: true, at: lastRun, checked: 0, alerts: [], watched: mints.length };
  }
  const alerts = [];
  let checked = 0;
  // Re-investigate in parallel: a serial run over 10 mints would not fit
  // the 10s Vercel Hobby function limit. Each mint is independent, and a
  // mint that fails is skipped without blocking the rest.
  const results = await Promise.allSettled(
    mints.map(async (mint) => {
      const prev = await readWatchEntry(store, mint);
      if (!prev) return null;
      const verdict = await investigate(client, mint);
      if (!verdict?.ok) return null;
      const triggers = evaluateTriggers(verdict, prev);
      const fired = triggers.filter((t) => t.fired);
      const newAlerts = fired.map((t) => ({
        at: now.toISOString(),
        id: t.id,
        label: t.label,
        current: t.current,
        threshold: t.threshold,
        bearStrength: verdict.bearStrength?.score ?? null,
        action: t.action,
      }));
      const prevScore = prev.bearStrength?.score;
      const newScore = verdict.bearStrength?.score;
      if (
        typeof prevScore === "number" &&
        typeof newScore === "number" &&
        Math.abs(newScore - prevScore) >= BEAR_MOVE_POINTS
      ) {
        newAlerts.push({
          at: now.toISOString(),
          id: "bear_strength_moved",
          label: `Bear strength moved from ${prevScore} to ${newScore}`,
          current: newScore,
          threshold: `${BEAR_MOVE_POINTS} points vs previous`,
          bearStrength: newScore,
          action: "alert + Blink",
        });
      }
      const entry = {
        ...prev,
        name: verdict.figures?.name ?? prev.name,
        symbol: verdict.figures?.symbol ?? prev.symbol,
        figures: verdict.figures,
        bearStrength: verdict.bearStrength ?? prev.bearStrength,
        facts: verdict.facts ?? prev.facts,
        updatedAt: now.toISOString(),
        history: [...(prev.history || []), snapshotOf(verdict)].slice(-MAX_HISTORY),
        alerts: [...newAlerts, ...(prev.alerts || [])].slice(0, MAX_ALERTS),
      };
      await writeWatchEntry(store, entry);
      return { checked: 1, alerts: newAlerts };
    })
  );
  for (const r of results) {
    if (r.status === "fulfilled" && r.value) {
      checked += r.value.checked;
      alerts.push(...r.value.alerts);
    }
  }
  await writeLastRun(store, now.toISOString());
  return { ran: true, throttled: false, at: now.toISOString(), checked, alerts, watched: mints.length };
}
