// Solana JSON-RPC over HTTPS (public mainnet endpoint, no key).
// Read-only: getTokenAccountsByOwner for the SPL Token and Token-2022
// programs. Uses the shared retry helper; throws only when every
// attempt failed at the network level, or when the RPC returns an error.
import { fetchWithRetry } from "./http.js";

const RPC_URL = "https://api.mainnet-beta.solana.com";
const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

export async function solanaRpc(method, params) {
  const { res } = await fetchWithRetry(RPC_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const data = await res.json();
  if (data?.error) {
    throw new Error(
      `Solana RPC ${method}: ${data.error.message ?? data.error.code ?? "?"}`
    );
  }
  return data?.result;
}

// All SPL token accounts for an address, both programs, merged by mint.
// Returns [{ mint, decimals, uiAmount }], uiAmount > 0 only.
export async function tokenAccountsByOwner(address) {
  const out = new Map();
  for (const programId of [TOKEN_PROGRAM, TOKEN_2022_PROGRAM]) {
    const result = await solanaRpc("getTokenAccountsByOwner", [
      address,
      { programId },
      { encoding: "jsonParsed" },
    ]);
    for (const v of result?.value ?? []) {
      const info = v?.account?.data?.parsed?.info;
      const ta = info?.tokenAmount;
      const mint = info?.mint;
      const uiAmount = Number(ta?.uiAmount ?? 0);
      if (!mint || !Number.isFinite(uiAmount) || uiAmount <= 0) continue;
      const prev = out.get(mint);
      if (prev) {
        prev.uiAmount += uiAmount;
      } else {
        out.set(mint, { mint, decimals: Number(ta?.decimals ?? 0), uiAmount });
      }
    }
  }
  return [...out.values()];
}
