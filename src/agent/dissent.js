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

const SIZES = [1000, 10000];

function attr(res) {
  return res?.ok ? res.data?.data?.attributes ?? null : null;
}

export async function investigate(client, mint, opts = {}) {
  const calls = [];
  const couldNotVerify = [];
  const note = (res) => {
    if (res?.call) calls.push(res.call);
  };

  // Pillar 1+2: token facts + pools (price, liquidity, volume, supply).
  const tok = await client.token(mint);
  note(tok);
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

  const pools = await client.tokenPools(mint);
  note(pools);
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
  const holders = await client.topHolders(mint);
  note(holders);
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

  // Pillar 4: exit — what selling a size actually returns (Jupiter quote).
  const sol = await client.call("/simple/price", { ids: "solana", vs_currencies: "usd" });
  note(sol);
  const solPrice = Number(sol?.data?.solana?.usd) || null;
  figures.exit = [];
  if (priceUsd && Number.isFinite(decimals) && solPrice) {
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
    for (const size of sizes) {
      const q = await sellQuote({ mint, decimals, usdSize: size, priceUsd });
      if (q?.call) calls.push(q.call);
      if (q?.ok) {
        const receivedUsd = q.outUsd * solPrice;
        figures.exit.push({
          sizeUsd: size,
          receivedUsd: Math.round(receivedUsd * 100) / 100,
          shortfallPct: Math.round(((size - receivedUsd) / size) * 10000) / 100,
          priceImpactPct: q.priceImpactPct,
          route: q.route,
        });
      } else if ((q?.error || "").includes("NO_ROUTES_FOUND")) {
        // Jupiter definitively has no route to sell this token right now.
        // That is a verified fact, not a missing one — it becomes a risk.
        figures.noExitRoute = true;
      } else {
        couldNotVerify.push(`exit quote for $${size} (${q?.error ?? "?"})`);
      }
    }
  } else {
    couldNotVerify.push("exit quotes (price, decimals or SOL price missing)");
  }

  // Pillar 5: history — 30d OHLCV on the deepest pool.
  if (deepest?.address) {
    const ohlcv = await client.poolOHLCV(deepest.address, "day", { limit: 30 });
    note(ohlcv);
    const candles = ohlcv?.ok ? ohlcv.data?.data?.attributes?.ohlcv_list ?? [] : [];
    if (candles.length >= 2) {
      const first = candles[0][4];
      const last = candles[candles.length - 1][4];
      figures.change30dPct = Math.round(((last - first) / first) * 10000) / 100;
      figures.candles30d = candles.length;
      // The close series, for the verdict page chart. Order only matters;
      // the chart spaces the points evenly across 30 days.
      figures.history30d = candles.map((c) => Number(c[4])).filter((n) => Number.isFinite(n));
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
      title: "A few wallets own most of it",
      flipsIf: "The top 10 holders fall below 50%.",
      figures: [{ label: "top 10 share", value: `${figures.top10SharePct}%`, source: "top_holders" }],
    });
  }
  risks.forEach((r, i) => (r.rank = i + 1));

  return { mint, ok: true, figures, risks, facts: factsFor(figures, risks), couldNotVerify, calls, exitScore: exitScore(figures) };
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
  top10: "The top 10 holders rise above 50%.",
};
function factsFor(figures, risks) {
  const facts = [];
  for (const r of risks.slice(0, 3)) {
    if (r.flipsIf) facts.push(r.flipsIf);
  }
  const fired = new Set(risks.map((r) => r.id));
  for (const id of ["noExitRoute", "exitShortfall", "turnover", "top10"]) {
    if (facts.length >= 3) break;
    if (!fired.has(id)) facts.push(TRIPWIRES[id]);
  }
  return facts.slice(0, 3);
}

// Exit score: 0 to 100, how easily you can leave. 100 is a free exit;
// 0 is no exit at all. The formula is Dissent's judgment, not a market
// fact: the $10,000 exit shortfall costs up to 40 points, concentration
// and thin liquidity cost the rest. Documented in ARCHITECTURE.md.
export function exitScore(figures) {
  if (figures.noExitRoute) return { score: 0, label: "No way out" };
  let s = 100;
  const e10 = (figures.exit || []).find((e) => e.sizeUsd === 10000);
  if (e10) s -= Math.min(e10.shortfallPct * 4, 40);
  if (figures.turnover24h > 10) s -= 15;
  else if (figures.turnover24h > 5) s -= 8;
  if (figures.top10SharePct > 50) s -= 15;
  else if (figures.top10SharePct > 30) s -= 8;
  if (figures.liquidityUsd < 10000) s -= 20;
  else if (figures.liquidityUsd < 100000) s -= 10;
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
  return { score: s, label };
}
