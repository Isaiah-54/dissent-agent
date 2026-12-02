// Watch triggers — pure logic, no network.
//
// evaluateTriggers(verdict, prev) compares a fresh verdict against the
// previous snapshot and returns the triggers it found. A trigger that
// fires is a fact to act on: the watch loop turns it into an alert + Blink
// (core) or an auto-derisk (armed mode).
//
// Thresholds are the policy, set once and visible here — not hidden in a
// model prompt.
export const DEFAULT_POLICY = {
  liquidityDropPct: 20, // liquidity fell this much vs previous snapshot
  exitWorsenPp: 2, // $10k exit shortfall rose this many points vs previous
  volumeDryupPct: 50, // 24h volume fell this much vs previous snapshot
};

export function evaluateTriggers(verdict, prev = {}, policy = DEFAULT_POLICY) {
  const f = verdict?.figures || {};
  const p = prev?.figures || {};
  const triggers = [];

  if (f.liquidityUsd && p.liquidityUsd) {
    const drop = ((p.liquidityUsd - f.liquidityUsd) / p.liquidityUsd) * 100;
    triggers.push({
      id: "liquidity_drop",
      label: "Liquidity draining",
      threshold: `-${policy.liquidityDropPct}% vs previous`,
      current: Math.round(drop * 100) / 100,
      fired: drop >= policy.liquidityDropPct,
      action: "alert + Blink",
    });
  }

  const exitNow = (f.exit || []).find((e) => e.sizeUsd === 10000);
  const exitPrev = (p.exit || []).find((e) => e.sizeUsd === 10000);
  if (exitNow && exitPrev) {
    const rise = exitNow.shortfallPct - exitPrev.shortfallPct;
    triggers.push({
      id: "exit_worsened",
      label: "Exit getting more expensive",
      threshold: `+${policy.exitWorsenPp}pp shortfall vs previous`,
      current: Math.round(rise * 100) / 100,
      fired: rise >= policy.exitWorsenPp,
      action: "alert + Blink",
    });
  }

  if (f.volume24hUsd && p.volume24hUsd) {
    const drop = ((p.volume24hUsd - f.volume24hUsd) / p.volume24hUsd) * 100;
    triggers.push({
      id: "volume_dryup",
      label: "Volume drying up",
      threshold: `-${policy.volumeDryupPct}% vs previous`,
      current: Math.round(drop * 100) / 100,
      fired: drop >= policy.volumeDryupPct,
      action: "alert + Blink",
    });
  }

  // Holder selling: the top 10 holders owned less of the supply at this
  // check than at the last one. A fall of 5 points or more means big
  // holders have been selling into the market. The holder figures are
  // live now (the Pro top holders endpoint returns the share directly),
  // so this trigger fires on real data. A missing holder figure on
  // either side means no comparison, never a fire.
  if (Number.isFinite(f.top10SharePct) && Number.isFinite(p.top10SharePct)) {
    const drop = p.top10SharePct - f.top10SharePct;
    triggers.push({
      id: "top_holder_sell",
      label: "Top holder selling",
      threshold: "top-10 share falls 5pp vs previous",
      current: Math.round(drop * 100) / 100,
      fired: drop >= 5,
      action: "alert + Blink",
    });
  } else {
    triggers.push({
      id: "top_holder_sell",
      label: "Top holder selling",
      threshold: "top-10 share falls 5pp vs previous",
      current: null,
      fired: false,
      action: "alert + Blink",
    });
  }

  return triggers;
}
