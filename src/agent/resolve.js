// Resolves what the user typed, a Solana mint address or a ticker,
// to a mint address. Tickers resolve through CoinGecko: /search finds the
// coin and /coins/{id} gives its Solana address; if that fails, the
// GeckoTerminal pool search takes the highest-liquidity Solana pool whose
// base token name matches the ticker. Returns { mint, resolvedFrom,
// resolvedName, citations } or throws an Error with code "NOT_FOUND".
// Citations are the call records behind the resolution, so the verdict can
// show how a ticker became a mint.
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function looksLikeMint(s) {
  return BASE58.test(String(s ?? "").trim());
}

export async function resolveInput(client, input) {
  const raw = String(input ?? "").trim();
  if (!raw) throw Object.assign(new Error("No token given."), { code: "NOT_FOUND" });
  if (looksLikeMint(raw)) return { mint: raw, resolvedFrom: null, resolvedName: null, citations: [] };
  const q = raw.toUpperCase();
  const citations = [];

  // 1. CoinGecko coin search (Pro client only): exact symbol match, then
  // the coin's Solana platform address.
  if (typeof client.search === "function" && typeof client.coin === "function") {
    try {
      const s = await client.search(raw);
      if (s?.call) citations.push(s.call);
      const coins = (s?.data?.coins ?? [])
        .filter((c) => String(c.symbol ?? "").toUpperCase() === q)
        .sort((a, b) => (a.market_cap_rank ?? 99999) - (b.market_cap_rank ?? 99999));
      for (const coin of coins) {
        try {
          const c = await client.coin(coin.id);
          if (c?.call) citations.push(c.call);
          const mint = c?.data?.platforms?.solana;
          if (mint && looksLikeMint(mint)) {
            return { mint, resolvedFrom: q, resolvedName: c.data?.name ?? coin.name ?? null, citations };
          }
        } catch {
          // Try the next coin with this symbol.
        }
      }
    } catch {
      // Fall through to pool search.
    }
  }

  // 2. Pool search: highest-liquidity Solana pool whose base token name
  // matches the ticker. If the search itself fails (not "no match" — the
  // call errored), say so instead of claiming the token does not exist.
  if (typeof client.searchPools === "function") {
    let r;
    try {
      r = await client.searchPools(raw);
    } catch {
      throw Object.assign(new Error("Token search failed. Please try again."), {
        code: "SEARCH_FAILED",
      });
    }
    if (r?.call) citations.push(r.call);
    if (r && r.ok === false) {
      throw Object.assign(
        new Error(`Token search failed (${r.status ?? "?"}). Please try again.`),
        { code: "SEARCH_FAILED" }
      );
    }
    const pools = (r?.data?.data ?? [])
      .filter((p) =>
        String(p?.relationships?.base_token?.data?.id ?? "").startsWith("solana_")
      )
      .filter((p) => {
        const base = String(p?.attributes?.name ?? "").split(" / ")[0].toLowerCase();
        const needle = raw.toLowerCase();
        return base.includes(needle) || needle.includes(base);
      })
      .sort(
        (a, b) =>
          Number(b?.attributes?.reserve_in_usd ?? 0) - Number(a?.attributes?.reserve_in_usd ?? 0)
      );
    const top = pools[0];
    const id = top?.relationships?.base_token?.data?.id ?? "";
    const mint = id.replace(/^solana_/, "");
    if (mint && looksLikeMint(mint)) {
      const name = String(top.attributes?.name ?? "").split(" / ")[0] || null;
      return { mint, resolvedFrom: q, resolvedName: name, citations };
    }
  }

  throw Object.assign(new Error(`Could not find a Solana token called ${q}.`), {
    code: "NOT_FOUND",
  });
}
