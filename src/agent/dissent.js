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

export async function investigate(client, mint) {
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
    return {
      mint,
      ok: false,
      error: `token lookup failed: ${tok?.status ?? "?"} ${tok?.error ?? ""}`.slice(0, 200),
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
    for (const size of SIZES) {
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
    } else {
      couldNotVerify.push("30d price history");
    }
  }

  // Rule-based draft risks (v0). Each risk names its figures; the prose
  // layer ranks and writes them up. No risk without a sourced figure.
  const risks = [];
  if (figures.noExitRoute) {
    risks.push({
      rank: 0,
      title: "No way out right now — no route to sell",
      figures: [
        { label: "Jupiter quote for $1,000", value: "no routes found", source: "jupiter/quote" },
        { label: "deepest pool liquidity", value: `$${Math.round(figures.liquidityUsd ?? 0)}`, source: figures.liquiditySource ?? "token" },
      ],
    });
  }
  const exit10k = figures.exit.find((e) => e.sizeUsd === 10000);
  if (exit10k && exit10k.shortfallPct > 5) {
    risks.push({
      rank: 0,
      title: "You cannot get out at the price you see",
      figures: [
        { label: "selling $10,000 returns", value: `$${exit10k.receivedUsd}`, source: "jupiter/quote" },
        { label: "shortfall", value: `${exit10k.shortfallPct}%`, source: "jupiter/quote" },
        { label: "price impact", value: `${exit10k.priceImpactPct}%`, source: "jupiter/quote" },
      ],
    });
  }
  if (figures.turnover24h && figures.turnover24h > 10) {
    risks.push({
      rank: 0,
      title: "Volume is far above the liquidity backing it",
      figures: [
        { label: "24h volume / liquidity", value: `${Math.round(figures.turnover24h * 10) / 10}x`, source: figures.volumeSource ?? "token" },
        { label: "24h volume", value: `$${Math.round(figures.volume24hUsd)}`, source: figures.volumeSource ?? "token" },
        { label: "liquidity", value: `$${Math.round(figures.liquidityUsd)}`, source: figures.liquiditySource ?? "token" },
      ],
    });
  }
  if (figures.top10SharePct && figures.top10SharePct > 50) {
    risks.push({
      rank: 0,
      title: "A few wallets own most of it",
      figures: [{ label: "top-10 share", value: `${figures.top10SharePct}%`, source: "top_holders" }],
    });
  }
  risks.forEach((r, i) => (r.rank = i + 1));

  return { mint, ok: true, figures, risks, couldNotVerify, calls };
}
