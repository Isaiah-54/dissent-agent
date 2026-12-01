// Shared fetch with retry — the VM's egress proxy drops Node fetch
// sockets intermittently, and Jupiter/Solana RPCs rate-limit under load.
// Retry network failures, HTTP 429 and 5xx with exponential backoff;
// honour Retry-After when the server sends one. Returns { res } on any
// HTTP response (including a final 429/5xx — the caller decides), and
// throws only when every attempt failed at the network level.
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function fetchWithRetry(url, options = {}, { attempts = 3, baseDelayMs = 1000, maxDelayMs = 10000 } = {}) {
  const headers = { connection: "close", ...(options.headers || {}) };
  let lastErr = null;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url, { ...options, headers });
      if ((res.status === 429 || res.status >= 500) && i < attempts - 1) {
        const retryAfter = Number(res.headers.get("retry-after") || 0);
        const wait = retryAfter
          ? Math.min(retryAfter * 1000, maxDelayMs)
          : Math.min(baseDelayMs * 2 ** i, maxDelayMs);
        await sleep(wait);
        continue;
      }
      return { res, status: res.status };
    } catch (e) {
      lastErr = e;
      if (i < attempts - 1) await sleep(Math.min(baseDelayMs * 2 ** i, maxDelayMs));
    }
  }
  throw lastErr ?? new Error("request failed");
}
