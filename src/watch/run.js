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
  MAX_DOWNGRADES,
  MAX_HISTORY,
  readLastRun,
  readWatchEntry,
  readWatchList,
  writeLastRun,
  writeWatchEntry,
} from "../agent/store.js";

const BEAR_MOVE_POINTS = 10;

// A downgrade: the bear strength fell by 10 points or more since the
// previous snapshot. That is Dissent's own call getting weaker, so it is
// recorded as a downgrade event, not just an alert: the track record
// keeps the miss. A fall of 9, a rise, or a first snapshot is not a
// downgrade. Pure: the watch run adds the timestamp and labels.
export const DOWNGRADE_POINTS = 10;
export function detectDowngrade(prevScore, newScore) {
  if (typeof prevScore !== "number" || typeof newScore !== "number") return null;
  const drop = prevScore - newScore;
  if (drop < DOWNGRADE_POINTS) return null;
  return { from: prevScore, to: newScore, drop };
}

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
    // Downgrades are recorded by the watch run, but a manual
    // re-investigation must not erase them: the record keeps the miss
    // even when the verdict is refreshed from the page.
    downgrades: prev.downgrades || [],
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
      const prevSnap = (prev.history || []).length ? prev.history[prev.history.length - 1] : null;
      const prevScore = prevSnap?.bearStrength ?? prev.bearStrength?.score;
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
      // A fall of 10 points or more is a downgrade: Dissent's earlier
      // call was too strong. It is stored on the entry alongside the
      // snapshots, newest first, so the track record can show it.
      const downgrade = detectDowngrade(prevScore, newScore);
      const downgrades = downgrade
        ? [
            {
              at: now.toISOString(),
              ...downgrade,
              fromLabel: prev.bearStrength?.label ?? null,
              toLabel: verdict.bearStrength?.label ?? null,
            },
            ...(prev.downgrades || []),
          ].slice(0, MAX_DOWNGRADES)
        : prev.downgrades || [];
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
        downgrades,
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
