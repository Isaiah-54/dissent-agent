// The autonomous loop: one watch run.
//
//   runWatch(client, store, { minIntervalMs, simulated })
// - Reads the watch list: every mint Dissent investigated. A verdict
//   becomes a watch entry automatically (watchVerdict, called from
//   /investigate), so the monitoring rules are the verdict's own facts.
// - For each watched mint, investigates fresh and compares against the
//   stored snapshot with evaluateTriggers.
// - A fired trigger, or a bear-strength move of 10 points or more,
//   becomes an alert event, stored on the entry. Every run appends a
//   snapshot to the entry's history, so the track record is a real
//   then-vs-now, not a claim.
// - Degraded data: a fresh verdict whose Data Confidence is below 40
//   is not recorded at all (no snapshot, no alert, no downgrade) and
//   the mint is listed as skipped in the result, so a broken feed can
//   never write a false move into the record.
// - Duplicate alerts are dropped: an alert with the same id and the
//   same current value as the latest stored alert is not recorded
//   again, and a downgrade with the same from and to as the latest
//   stored one is not recorded again.
// - Simulated runs ({ simulated: true }) tag every alert, downgrade
//   and snapshot they record, and the pages render that tag, so a
//   drill never mixes with real events.
// - Self-throttling: if the last run was less than minIntervalMs ago it
//   returns without re-investigating, so a public endpoint anyone can
//   hit cannot burn the CoinGecko quota. A mint that fails to
//   investigate is skipped and never blocks the rest.
// Returns { ran, checked, alerts, at, throttled, skipped, simulated }.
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

function snapshotOf(verdict, simulated) {
  const f = verdict.figures || {};
  const exit10k = (f.exit || []).find((e) => e.sizeUsd === 10000);
  const snap = {
    at: new Date().toISOString(),
    bearStrength: verdict.bearStrength?.score ?? null,
    liquidityUsd: f.liquidityUsd ?? null,
    volume24hUsd: f.volume24hUsd ?? null,
    top10SharePct: f.top10SharePct ?? null,
    exit10kShortfall: exit10k?.shortfallPct ?? null,
  };
  if (simulated) snap.simulated = true;
  return snap;
}

// Data Confidence below 40 means the fresh verdict is built on broken
// evidence. It must not enter the record: no snapshot, no alert, no
// downgrade, and the mint is reported as skipped.
export const MIN_CONFIDENCE = 40;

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

export async function runWatch(client, store, { minIntervalMs = 10 * 60 * 1000, simulated = false } = {}) {
  const now = new Date();
  const lastRun = await readLastRun(store);
  const mints = await readWatchList(store);
  if (lastRun && now - new Date(lastRun) < minIntervalMs) {
    return { ran: false, throttled: true, at: lastRun, checked: 0, alerts: [], skipped: [], watched: mints.length, simulated };
  }
  const alerts = [];
  const skipped = [];
  let checked = 0;
  // Re-investigate in parallel: a serial run over 10 mints would not fit
  // the 10s Vercel Hobby function limit. Each mint is independent, and a
  // mint that fails is skipped without blocking the rest.
  const results = await Promise.allSettled(
    mints.map(async (mint) => {
      const prev = await readWatchEntry(store, mint);
      if (!prev) return null;
      const verdict = await investigate(client, mint);
      if (!verdict?.ok) return { skipped: { mint, reason: "investigation failed" } };
      // Degraded data guard: a verdict built on too little evidence
      // does not enter the record at all.
      const confidence = verdict.dataConfidence?.score;
      if (typeof confidence === "number" && confidence < MIN_CONFIDENCE) {
        return { skipped: { mint, reason: `data confidence ${confidence}, below ${MIN_CONFIDENCE}` } };
      }
      const triggers = evaluateTriggers(verdict, prev);
      const fired = triggers.filter((t) => t.fired);
      const latestAlert = (prev.alerts || [])[0];
      let newAlerts = fired.map((t) => ({
        at: now.toISOString(),
        id: t.id,
        label: t.label,
        current: t.current,
        threshold: t.threshold,
        bearStrength: verdict.bearStrength?.score ?? null,
        action: t.action,
        ...(simulated ? { simulated: true } : {}),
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
          ...(simulated ? { simulated: true } : {}),
        });
      }
      // Duplicate prevention: an alert identical to the latest stored
      // one (same id, same current value) is a repeat of the same fact,
      // not a new event, so it is dropped before recording.
      newAlerts = newAlerts.filter(
        (a) => !(latestAlert && latestAlert.id === a.id && latestAlert.current === a.current)
      );
      // A fall of 10 points or more is a downgrade: Dissent's earlier
      // call was too strong. It is stored on the entry alongside the
      // snapshots, newest first, so the track record can show it. A
      // downgrade identical to the latest stored one is not recorded
      // again.
      const downgrade = detectDowngrade(prevScore, newScore);
      const latestDowngrade = (prev.downgrades || [])[0];
      const isDuplicateDowngrade =
        downgrade && latestDowngrade && latestDowngrade.from === downgrade.from && latestDowngrade.to === downgrade.to;
      const downgrades = downgrade && !isDuplicateDowngrade
        ? [
            {
              at: now.toISOString(),
              ...downgrade,
              fromLabel: prev.bearStrength?.label ?? null,
              toLabel: verdict.bearStrength?.label ?? null,
              ...(simulated ? { simulated: true } : {}),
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
        history: [...(prev.history || []), snapshotOf(verdict, simulated)].slice(-MAX_HISTORY),
        alerts: [...newAlerts, ...(prev.alerts || [])].slice(0, MAX_ALERTS),
        downgrades,
      };
      await writeWatchEntry(store, entry);
      return { checked: 1, alerts: newAlerts };
    })
  );
  for (const r of results) {
    if (r.status === "fulfilled" && r.value) {
      checked += r.value.checked ?? 0;
      alerts.push(...(r.value.alerts ?? []));
      if (r.value.skipped) skipped.push(r.value.skipped);
    }
  }
  await writeLastRun(store, now.toISOString());
  return { ran: true, throttled: false, at: now.toISOString(), checked, alerts, skipped, watched: mints.length, simulated };
}
