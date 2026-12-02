// Dissent engine v0 — numbers first, prose later.
//
// investigate(client, mint) gathers the five bear-case pillars from live
// CoinGecko + Jupiter data and returns a structured verdict. Every figure
// carries the call behind it (see client.js citations). Nothing is
// invented: a figure that cannot be sourced lands in couldNotVerify and
// never becomes a risk.
//
// The LLM prose layer (NEAR AI via the workspace helper) turns this
// structure into the written bear case in a later step. The structure is
// the product: it is what the watch loop and the actions are built on.
import { sellQuote, WSOL } from "../solana/jupiter.js";
import { fetchRugcheck } from "../solana/rugcheck.js";

const SIZES = [1000, 5000, 10000];

function attr(res) {
  return res?.ok ? res.data?.data?.attributes ?? null : null;
}

export async function investigate(client, mint, opts = {}) {
  const calls = [];
  const couldNotVerify = [];
  const note = (res) => {
    if (res?.call) calls.push(res.call);
  };

  // Pillar 1+2+3: token facts, pools and holders. The three calls need
  // only the mint, so they run in parallel instead of one after another:
  // the wall time is the slowest call, not the sum. That is what keeps a
  // single investigation inside the 10 second Vercel function limit.
  const [tok, pools, holders, sec] = await Promise.all([
    client.token(mint),
    client.tokenPools(mint),
    client.topHolders(mint),
    fetchRugcheck(mint),
  ]);
  note(tok);
  note(pools);
  note(holders);
  note(sec);
  const t = attr(tok);
  if (!t) {
    // A 404 here means CoinGecko has no token at this address. A wallet
    // address looks exactly like a mint, so say so plainly and point at
    // the portfolio check instead of leaking the raw API payload.
    const notAToken = tok?.status === 404;
    return {
      mint,
      ok: false,
      code: notAToken ? "NOT_A_TOKEN" : undefined,
      error: notAToken
        ? "No token found at that address. If you pasted a wallet address, use the 'Check a whole wallet' section on the home page instead."
        : "The token lookup failed. Please try again.",
      calls,
      couldNotVerify: ["token facts"],
    };
  }
  const priceUsd = Number(t.price_usd);
  const decimals = Number(t.decimals);
  const figures = {
    name: t.name,
    symbol: t.symbol,
    priceUsd,
    marketCapUsd: Number(t.market_cap_usd) || null,
    fdvUsd: Number(t.fdv_usd) || null,
    volume24hUsd: Number(t.volume_usd?.h24 ?? t.volume_24h_usd) || null,
    liquidityUsd: Number(t.total_reserve_in_usd) || null,
    totalSupply: t.total_supply ?? null,
    decimals,
  };

  // Pools, from the parallel fetch above.
  const poolList = pools?.ok ? pools.data?.data ?? [] : [];
  const deepest = poolList
    .map((p) => p?.attributes)
    .filter(Boolean)
    .sort((a, b) => Number(b.reserve_in_usd || 0) - Number(a.reserve_in_usd || 0))[0];
  if (deepest) {
    figures.deepestPool = {
      address: deepest.address ?? null,
      dex: deepest.dex_id ?? null,
      reserveUsd: Number(deepest.reserve_in_usd) || null,
      volume24hUsd: Number(deepest.volume_usd?.h24) || null,
      priceChange24hPct: Number(deepest.price_change_percentage?.h24) || null,
    };
  } else {
    couldNotVerify.push("deepest pool");
  }

  // Fresh tokens often have null token-level stats; fall back to the
  // deepest pool's numbers (labelled as pool-level by their source).
  if (!figures.liquidityUsd && deepest?.reserve_in_usd) {
    figures.liquidityUsd = Number(deepest.reserve_in_usd);
    figures.liquiditySource = "deepest pool";
  }
  if (!figures.volume24hUsd && deepest?.volume_usd?.h24) {
    figures.volume24hUsd = Number(deepest.volume_usd.h24);
    figures.volumeSource = "deepest pool";
  }
  if (figures.volume24hUsd && figures.liquidityUsd) {
    figures.turnover24h = figures.volume24hUsd / figures.liquidityUsd;
  } else {
    couldNotVerify.push("turnover (volume or liquidity missing)");
  }

  // Pillar 3: holders. Pro returns { data: { attributes: { holders: [...] } } };
  // the dev adapter returned a bare array. Accept both shapes.
  const rows = holders?.ok
    ? holders.data?.data?.attributes?.holders ??
      (Array.isArray(holders.data?.data) ? holders.data.data : null)
    : null;
  if (Array.isArray(rows)) {
    const top10 = rows.slice(0, 10).reduce((s, h) => s + Number(h?.percentage ?? h?.attributes?.percentage ?? 0), 0);
    figures.top10SharePct = top10 ? Math.round(top10 * 100) / 100 : null;
    figures.holderCount = rows.length || null;
  } else {
    couldNotVerify.push(`top holders (endpoint returned ${holders?.status ?? "?"})`);
  }

  // Security: RugCheck is the one security source. A missing report is
  // a missing figure, never a risk and never a zero: it lands in
  // couldNotVerify and the score does not move.
  if (sec?.ok && sec.security) {
    figures.security = sec.security;
  } else {
    figures.security = null;
    couldNotVerify.push("security flags (RugCheck unreachable)");
  }

  // Pillar 4: exit — what selling a size actually returns (Jupiter quote).
  // The SOL price is only fetched when a quote can actually run. The
  // quotes for the exit sizes are independent, so they run in parallel
  // instead of one after another: the wall time is the slowest quote.
  figures.exit = [];
  // Standard exit sizes, plus the user's own amount when given (the
  // "what does MY bag get if I sell now" check). Validated: $10 to $1M.
  const sizes = [...SIZES];
  const customSize = Number(opts.sizeUsd);
  if (Number.isFinite(customSize) && customSize >= 10 && customSize <= 1000000) {
    const s = Math.round(customSize);
    if (!sizes.includes(s)) sizes.push(s);
    sizes.sort((a, b) => a - b);
    figures.yourSizeUsd = s;
  }
  let solPrice = null;
  if (priceUsd && Number.isFinite(decimals)) {
    const sol = await client.call("/simple/price", { ids: "solana", vs_currencies: "usd" });
    note(sol);
    solPrice = Number(sol?.data?.solana?.usd) || null;
  }
  if (priceUsd && Number.isFinite(decimals) && solPrice) {
    const quoteResults = await Promise.all(
      sizes.map((size) => sellQuote({ mint, decimals, usdSize: size, priceUsd }))
    );
    const built = buildExitFigures(sizes, quoteResults, solPrice);
    for (const q of quoteResults) if (q?.call) calls.push(q.call);
    figures.exit = built.exit;
    if (built.noExitRoute) figures.noExitRoute = true;
    for (const f of built.failed) couldNotVerify.push(`exit quote for $${f.size} (${f.error})`);
  } else {
    couldNotVerify.push("exit quotes (price, decimals or SOL price missing)");
  }

  // Pillar 5: history — 30d OHLCV on the deepest pool.
  if (deepest?.address) {
    const ohlcv = await client.poolOHLCV(deepest.address, "day", { limit: 30 });
    note(ohlcv);
    const candles = ohlcv?.ok ? ohlcv.data?.data?.attributes?.ohlcv_list ?? [] : [];
    if (candles.length >= 2) {
      // The close series, for the verdict page chart. Order only matters;
      // the chart spaces the points evenly across 30 days.
      figures.history30d = candles.map((c) => Number(c[4])).filter((n) => Number.isFinite(n));
      const stats = historyStats(figures.history30d);
      figures.change30dPct = stats.change30dPct;
      figures.drawdown30dPct = stats.drawdown30dPct;
      figures.volatility30dPct = stats.volatility30dPct;
      figures.candles30d = candles.length;
    } else {
      couldNotVerify.push("30d price history");
    }
  }

  // Rule-based draft risks (v0). Each risk names its figures; the prose
  // layer ranks and writes them up. No risk without a sourced figure.
  const risks = [];
  if (figures.noExitRoute) {
    risks.push({
      id: "noExitRoute",
      rank: 0,
      title: "No way out right now: no route to sell",
      flipsIf: "Jupiter finds a route to sell.",
      figures: [
        { label: "Jupiter quote for $1,000", value: "no routes found", source: "jupiter/quote" },
        { label: "deepest pool liquidity", value: `$${Math.round(figures.liquidityUsd ?? 0)}`, source: figures.liquiditySource ?? "token" },
      ],
    });
  }
  const exit10k = figures.exit.find((e) => e.sizeUsd === 10000);
  if (exit10k && exit10k.shortfallPct > 5) {
    risks.push({
      id: "exitShortfall",
      rank: 0,
      title: "You cannot get out at the price you see",
      flipsIf: "Selling $10,000 loses less than 5%.",
      figures: [
        { label: "selling $10,000 returns", value: `$${exit10k.receivedUsd}`, source: "jupiter/quote" },
        { label: "shortfall", value: `${exit10k.shortfallPct}%`, source: "jupiter/quote" },
        { label: "price impact", value: `${exit10k.priceImpactPct}%`, source: "jupiter/quote" },
      ],
    });
  }
  if (figures.turnover24h && figures.turnover24h > 10) {
    risks.push({
      id: "turnover",
      rank: 0,
      title: "Volume is far above the liquidity backing it",
      flipsIf: "24h volume falls below 10 times liquidity.",
      figures: [
        { label: "24h volume / liquidity", value: `${Math.round(figures.turnover24h * 10) / 10}x`, source: figures.volumeSource ?? "token" },
        { label: "24h volume", value: `$${Math.round(figures.volume24hUsd)}`, source: figures.volumeSource ?? "token" },
        { label: "liquidity", value: `$${Math.round(figures.liquidityUsd)}`, source: figures.liquiditySource ?? "token" },
      ],
    });
  }
  if (figures.top10SharePct && figures.top10SharePct > 50) {
    risks.push({
      id: "top10",
      rank: 0,
      title: "A few accounts own most of it",
      flipsIf: "The top 10 accounts fall below 50%.",
      figures: [{ label: "top 10 accounts share", value: `${figures.top10SharePct}%`, source: "top_holders" }],
    });
  }
  // Price instability: the exit quote is a snapshot. A token that fell
  // hard from its 30 day peak, or swings several percent a day, may not
  // trade at the quoted price by the time a sale lands. The risk fires
  // when either leg crosses its line; the flip needs both legs to clear.
  const dd = Number(figures.drawdown30dPct);
  const vol = Number(figures.volatility30dPct);
  if ((Number.isFinite(dd) && dd > 30) || (Number.isFinite(vol) && vol > 5)) {
    const figs = [];
    if (Number.isFinite(dd) && dd > 30) figs.push({ label: "30 day drawdown", value: `${dd}%`, source: "deepest pool" });
    if (Number.isFinite(vol) && vol > 5) figs.push({ label: "daily price swings", value: `${vol}%`, source: "deepest pool" });
    risks.push({
      id: "priceUnstable",
      rank: 0,
      title: "The price swings too much to trust the exit quote",
      flipsIf: "The 30 day drawdown falls below 30% and daily price swings fall below 5%.",
      figures: figs,
    });
  }
  // Security risks come from the RugCheck report, not from a model. A
  // set mint authority means more supply can be created; a set freeze
  // authority means accounts can be frozen. Both are falsifiable: the
  // risk clears when the authority is renounced.
  const secFig = figures.security;
  if (secFig?.mintAuthoritySet) {
    risks.push({
      id: "mintAuthority",
      rank: 0,
      title: "More supply can be minted",
      flipsIf: "The mint authority is renounced.",
      figures: [{ label: "mint authority", value: "set", source: "rugcheck" }],
    });
  }
  if (secFig?.freezeAuthoritySet) {
    risks.push({
      id: "freezeAuthority",
      rank: 0,
      title: "Accounts can be frozen",
      flipsIf: "The freeze authority is renounced.",
      figures: [{ label: "freeze authority", value: "set", source: "rugcheck" }],
    });
  }
  // Confidence per risk: High when every figure came from a live call at
  // token level. Medium when a figure fell back to pool level data, which
  // is one step removed from the token itself. A risk never claims more
  // certainty than its weakest figure.
  for (const r of risks) {
    const pooled = (r.figures || []).some((f) => f.source === "deepest pool");
    r.confidence = pooled ? "Medium" : "High";
    if (pooled) r.confidenceNote = "A figure here is pool level, not token level.";
  }
  risks.forEach((r, i) => (r.rank = i + 1));

  return {
    mint,
    ok: true,
    figures,
    risks,
    facts: factsFor(figures, risks),
    bestCase: risks.length ? [] : bestCaseFor(figures),
    caseAgainst: caseAgainst(figures, risks),
    couldNotVerify,
    calls,
    exitScore: exitScore(figures),
    bearStrength: bearStrength(figures),
    dataConfidence: dataConfidence(figures),
  };
}

// The best available bear case when no risk fires: the sourced facts
// nearest to a risk line, strongest first. Every line is a true number
// from the live figures, framed as the argument against holding. Nothing
// is invented: if nothing is near a line, the list is empty and the
// verdict says so plainly.
export function bestCaseFor(figures) {
  const cands = [];
  const top10 = Number(figures.top10SharePct);
  if (Number.isFinite(top10) && top10 >= 20) {
    cands.push({ near: top10 / 50, text: `The top 10 accounts own ${top10}% of the supply.` });
  }
  const turn = Number(figures.turnover24h);
  if (Number.isFinite(turn) && turn >= 5 && turn <= 10) {
    cands.push({
      near: turn / 10,
      text: `24h volume is ${Math.round(turn * 10) / 10}x the liquidity backing it.`,
    });
  }
  const e10 = (figures.exit || []).find((e) => e.sizeUsd === 10000);
  const short = e10 ? Number(e10.shortfallPct) : NaN;
  if (Number.isFinite(short) && short >= 1 && short <= 5) {
    cands.push({ near: short / 5, text: `Selling $10,000 loses ${short}%.` });
  }
  const chg = Number(figures.change30dPct);
  if (Number.isFinite(chg) && Math.abs(chg) >= 20) {
    cands.push({
      near: Math.min(Math.abs(chg) / 50, 0.9),
      text:
        chg > 0
          ? `The price is up ${chg}% in 30 days, so you are buying after the move.`
          : `The price is down ${Math.abs(chg)}% in 30 days.`,
    });
  }
  const liq = Number(figures.liquidityUsd);
  const mcap = Number(figures.marketCapUsd);
  if (Number.isFinite(liq) && liq < 100000) {
    cands.push({
      near: 1 - liq / 100000,
      text:
        Number.isFinite(mcap) && mcap > 0
          ? `Only $${Math.round(liq).toLocaleString("en-US")} of liquidity backs a $${Math.round(mcap).toLocaleString("en-US")} market cap.`
          : `Only $${Math.round(liq).toLocaleString("en-US")} of liquidity backs it.`,
    });
  }
  // Near the price instability lines: a drawdown or daily swings just
  // under the risk thresholds are still the strongest available case.
  const dd = Number(figures.drawdown30dPct);
  if (Number.isFinite(dd) && dd >= 20 && dd <= 30) {
    cands.push({ near: dd / 30, text: `The price fell ${dd}% from its 30 day peak.` });
  }
  const vol = Number(figures.volatility30dPct);
  if (Number.isFinite(vol) && vol >= 3 && vol <= 5) {
    cands.push({ near: vol / 5, text: `The price moves ${vol}% a day on average.` });
  }
  cands.sort((a, b) => b.near - a.near);
  return cands.slice(0, 3).map((c) => c.text);
}

// The memo's argument in one paragraph: the top risk written as a
// sentence, or the best available case when nothing fired, or the honest
// fallback when the live numbers give no argument at all.
export function caseAgainst(figures, risks) {
  const top = (risks || [])[0];
  if (top) {
    switch (top.id) {
      case "noExitRoute":
        return "Jupiter finds no route to sell this token at any size. The price exists, the exit does not.";
      case "exitShortfall": {
        const e10 = (figures.exit || []).find((e) => e.sizeUsd === 10000);
        return e10
          ? `Selling $10,000 returns only $${Math.round(e10.receivedUsd).toLocaleString("en-US")}, a ${e10.shortfallPct}% shortfall. The price you see is not the price you get.`
          : "Selling $10,000 loses more than 5%. The price you see is not the price you get.";
      }
      case "turnover": {
        const turn = Number(figures.turnover24h);
        return Number.isFinite(turn)
          ? `24h volume runs ${Math.round(turn * 10) / 10}x the liquidity backing it. The market is trading far more than the pool can absorb.`
          : "24h volume runs far above the liquidity backing it.";
      }
      case "top10": {
        const pct = Number(figures.top10SharePct);
        return Number.isFinite(pct)
          ? `A small group of accounts controls ${pct}% of supply. At current liquidity, coordinated selling by the top accounts would move the price before you can fully leave.`
          : "A small group of accounts controls most of the supply.";
      }
      case "priceUnstable": {
        const dd = Number(figures.drawdown30dPct);
        const vol = Number(figures.volatility30dPct);
        const bits = [];
        if (Number.isFinite(dd) && dd > 30) bits.push(`fell ${dd}% from its 30 day peak`);
        if (Number.isFinite(vol) && vol > 5) bits.push(`moves ${vol}% a day on average`);
        return bits.length
          ? `The price ${bits.join(" and ")}. The exit quote is a snapshot that may not hold by the time you sell.`
          : top.title;
      }
      default:
        return top.title;
    }
  }
  const best = bestCaseFor(figures);
  if (best.length) return best.join(" ");
  return "Current data does not support a strong bear case.";
}

// The three facts that would prove the bear case wrong. The flips of the
// risks that fired, strongest first, padded with the tripwires for the
// risks that did not fire — so the list always has three falsifiable
// facts, even on a clean pass (there they are the conditions under which
// a bear case would appear).
const TRIPWIRES = {
  noExitRoute: "Jupiter stops finding a route to sell.",
  exitShortfall: "Selling $10,000 loses more than 5%.",
  turnover: "24h volume rises above 10 times liquidity.",
  top10: "The top 10 accounts rise above 50%.",
  priceUnstable: "The price falls more than 30% from its 30 day peak or swings more than 5% a day.",
  mintAuthority: "The mint authority is set.",
  freezeAuthority: "The freeze authority is set.",
};
function factsFor(figures, risks) {
  const facts = [];
  for (const r of risks.slice(0, 3)) {
    if (r.flipsIf) facts.push(r.flipsIf);
  }
  const fired = new Set(risks.map((r) => r.id));
  for (const id of ["noExitRoute", "exitShortfall", "turnover", "top10", "priceUnstable", "mintAuthority", "freezeAuthority"]) {
    if (facts.length >= 3) break;
    if (!fired.has(id)) facts.push(TRIPWIRES[id]);
  }
  return facts.slice(0, 3);
}

// Price history from a close series: the 30 day change, the largest
// fall from a peak (drawdown), and the daily volatility (the standard
// deviation of daily returns, in percent per day). Pure arithmetic on
// the closes the OHLCV call already returned, no new call.
export function historyStats(closes) {
  if (!Array.isArray(closes) || closes.length < 2) return { change30dPct: null, drawdown30dPct: null, volatility30dPct: null };
  const first = closes[0];
  const last = closes[closes.length - 1];
  let peak = first;
  let maxDd = 0;
  for (const c of closes) {
    if (c > peak) peak = c;
    const dd = ((peak - c) / peak) * 100;
    if (dd > maxDd) maxDd = dd;
  }
  const rets = [];
  for (let i = 1; i < closes.length; i++) rets.push((closes[i] - closes[i - 1]) / closes[i - 1]);
  const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
  const variance = rets.reduce((a, r) => a + (r - mean) ** 2, 0) / rets.length;
  return {
    change30dPct: Math.round(((last - first) / first) * 10000) / 100,
    drawdown30dPct: Math.round(maxDd * 100) / 100,
    volatility30dPct: Math.round(Math.sqrt(variance) * 10000) / 100,
  };
}

// Exit figures from Jupiter quote results: what selling each size
// actually returns, in USD. Pure arithmetic on the quote outputs and
// the live SOL price, so the money math is testable without the network.
// A quote that returns more than the spot value is a gain (negative
// shortfall), not an error. NO_ROUTES_FOUND is a verified fact — no
// route to sell — not a missing figure. Any other quote failure is a
// missing figure for that size.
export function buildExitFigures(sizes, quoteResults, solPrice) {
  const exit = [];
  const failed = [];
  let noExitRoute = false;
  quoteResults.forEach((q, i) => {
    const size = sizes[i];
    if (q?.ok) {
      const receivedUsd = q.outUsd * solPrice;
      exit.push({
        sizeUsd: size,
        receivedUsd: Math.round(receivedUsd * 100) / 100,
        shortfallPct: Math.round(((size - receivedUsd) / size) * 10000) / 100,
        priceImpactPct: q.priceImpactPct,
        route: q.route,
      });
    } else if ((q?.error || "").includes("NO_ROUTES_FOUND")) {
      noExitRoute = true;
    } else {
      failed.push({ size, error: q?.error ?? "?" });
    }
  });
  return { exit, noExitRoute, failed };
}

// Exit Health: 0 to 100, how easily you can leave. 100 is a free exit;
// 0 is no exit at all. The formula is Dissent's judgment, not a market
// fact: the $10,000 exit shortfall costs up to 40 points, high turnover
// and thin liquidity cost the rest. Concentration, price instability
// and security are NOT exit costs: they belong to Bear Strength, the
// independent case against holding. Documented in ARCHITECTURE.md.
// The parts are the deductions that built the score, so the verdict page
// can show the working instead of just the number.
export function exitScore(figures) {
  if (figures.noExitRoute) return { score: 0, label: "No way out", parts: [{ label: "No route to sell", points: null }] };
  let s = 100;
  const parts = [];
  const e10 = (figures.exit || []).find((e) => e.sizeUsd === 10000);
  if (e10) {
    const p = Math.min(e10.shortfallPct * 4, 40);
    // Only deductions that move the rounded score are listed, so the
    // parts add up to the number shown.
    if (p >= 1) parts.push({ label: "Exit cost", points: Math.round(p * 10) / 10 });
    s -= p;
  }
  if (figures.turnover24h > 10) {
    parts.push({ label: "Volume above liquidity", points: 15 });
    s -= 15;
  } else if (figures.turnover24h > 5) {
    parts.push({ label: "Volume above liquidity", points: 8 });
    s -= 8;
  }
  // A missing liquidity figure is not thin liquidity: null must not
  // move the score. It is already listed in couldNotVerify.
  if (Number.isFinite(figures.liquidityUsd)) {
    if (figures.liquidityUsd < 10000) {
      parts.push({ label: "Thin liquidity", points: 20 });
      s -= 20;
    } else if (figures.liquidityUsd < 100000) {
      parts.push({ label: "Thin liquidity", points: 10 });
      s -= 10;
    }
  }
  s = Math.max(0, Math.min(100, Math.round(s)));
  const label =
    s >= 80
      ? "Easy to leave"
      : s >= 60
        ? "Leaving costs a little"
        : s >= 40
          ? "Leaving costs you"
          : s >= 20
            ? "Hard to leave"
            : "Almost no way out";
  return { score: s, label, parts };
}

// Bear Strength: 0 to 100, how strong the evidence against holding is.
// 100 is the strongest case (no way out at all); 0 is no case. This is
// an INDEPENDENT calculation from the evidence, not 100 minus Exit
// Health: a token can be easy to leave and still have a strong case
// against it (concentrated holders, a live mint authority), and a token
// can be hard to leave with no case beyond the exit itself. Each
// pillar contributes capped points, so no single figure decides the
// number alone. Missing figures contribute nothing: a missing holder
// report is not dispersed holders, and a missing security report is
// not a clean token.
export function bearStrength(figures) {
  if (figures.noExitRoute) return { score: 100, label: "No way out", parts: [{ label: "No route to sell", points: null }] };
  let s = 0;
  const parts = [];
  if (figures.top10SharePct > 50) {
    parts.push({ label: "Concentration", points: 15 });
    s += 15;
  } else if (figures.top10SharePct > 30) {
    parts.push({ label: "Concentration", points: 8 });
    s += 8;
  }
  // Security, from the RugCheck report only. A set mint authority means
  // supply can grow; a set freeze authority means accounts can be
  // frozen; a danger-level flag is a named risk from the report. Warn
  // level flags add nothing. A missing report adds nothing.
  const secFig = figures.security;
  if (secFig?.mintAuthoritySet) {
    parts.push({ label: "Mint authority set", points: 15 });
    s += 15;
  }
  if (secFig?.freezeAuthoritySet) {
    parts.push({ label: "Freeze authority set", points: 10 });
    s += 10;
  }
  const danger = (secFig?.risks || []).filter((r) => r.level === "danger");
  for (const d of danger.slice(0, 2)) {
    parts.push({ label: `RugCheck danger flag: ${d.name}`, points: 10 });
    s += 10;
  }
  // Price instability: the exit quote is a snapshot, and a token whose
  // price fell hard from its 30 day peak or swings several percent a
  // day may not trade at the quoted price by the time a sale lands.
  // The lines are set where the move stops looking like ordinary
  // memecoin noise: a 30% drawdown is a broken trend, 5% daily swings
  // are a rough ride, and the top tiers (50% drawdown, 8% daily) are
  // the kind of instability that strands sellers. A missing history
  // figure adds nothing, same as a missing liquidity figure.
  const dd = Number(figures.drawdown30dPct);
  if (Number.isFinite(dd)) {
    if (dd > 50) {
      parts.push({ label: "30 day drawdown", points: 10 });
      s += 10;
    } else if (dd > 30) {
      parts.push({ label: "30 day drawdown", points: 5 });
      s += 5;
    }
  }
  const vol = Number(figures.volatility30dPct);
  if (Number.isFinite(vol)) {
    if (vol > 8) {
      parts.push({ label: "Daily price swings", points: 8 });
      s += 8;
    } else if (vol > 5) {
      parts.push({ label: "Daily price swings", points: 4 });
      s += 4;
    }
  }
  if (figures.turnover24h > 10) {
    parts.push({ label: "Volume above liquidity", points: 15 });
    s += 15;
  } else if (figures.turnover24h > 5) {
    parts.push({ label: "Volume above liquidity", points: 8 });
    s += 8;
  }
  s = Math.max(0, Math.min(100, Math.round(s)));
  const label =
    s >= 80
      ? "Strong case against holding"
      : s >= 60
        ? "Real case against holding"
        : s >= 40
          ? "Some case against holding"
          : s >= 20
            ? "Weak case against holding"
            : "Almost no case against holding";
  return { score: s, label, parts };
}

// Data Confidence: 0 to 100, how complete the evidence behind the
// verdict is. Six evidence sources, each weighted by how much the
// verdict leans on it. A source counts when it was fetched live in
// this investigation; a source that failed to fetch counts as missing,
// never as clean. Missing data never reads as zero risk: the metrics
// that depend on a missing figure say so by contributing nothing, and
// this number drops instead. The verdict lists exactly which sources
// are missing.
export const CONFIDENCE_SOURCES = [
  { id: "token", label: "Token figures", weight: 20 },
  { id: "pool", label: "Pool figures", weight: 15 },
  { id: "holders", label: "Holder figures", weight: 15 },
  { id: "security", label: "RugCheck report", weight: 15 },
  { id: "history", label: "30 day history", weight: 15 },
  { id: "exit", label: "Exit quotes", weight: 20 },
];
export function dataConfidence(figures) {
  const f = figures || {};
  const present = {
    token: Number.isFinite(f.priceUsd) && f.priceUsd > 0,
    pool: f.deepestPool != null,
    holders: Number.isFinite(f.top10SharePct),
    security: f.security != null,
    history: Array.isArray(f.history30d) && f.history30d.length >= 2,
    exit: Array.isArray(f.exit) && f.exit.length > 0,
  };
  const parts = [];
  const missing = [];
  let s = 0;
  for (const src of CONFIDENCE_SOURCES) {
    if (present[src.id]) {
      parts.push({ label: src.label, points: src.weight });
      s += src.weight;
    } else {
      missing.push(src.label);
    }
  }
  const label =
    s >= 80
      ? "Solid evidence"
      : s >= 60
        ? "Most evidence present"
        : s >= 40
          ? "Some evidence missing"
          : "Most evidence missing";
  return { score: s, label, parts, missing };
}
