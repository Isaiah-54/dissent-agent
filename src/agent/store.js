// Persistent store for the watch loop and the track record.
//
// Two backends, one shape. On Vercel, Vercel KV (Upstash Redis REST)
// when the REST url and token are set. Vercel injects them under two
// different names depending on how the store was created: the Upstash
// marketplace integration uses UPSTASH_REDIS_REST_URL /
// UPSTASH_REDIS_REST_TOKEN, the Vercel KV integration uses
// KV_REST_API_URL / KV_REST_API_TOKEN. Both point at the same Upstash
// REST API, so the store accepts either pair. Locally, one JSON file
// per key under state/watch/.
// Every call is best-effort and never throws: on a read-only filesystem
// (Vercel without a KV store) or a failed REST call it returns
// { ok: false } and the caller carries on without the store.
//
// Keys:
//   watch:list        array of watched mints, most recent first, cap 10
//   watch:<mint>      the watch entry: figures, bear strength, facts,
//                     history of snapshots, alerts
//   watch:lastrun     ISO timestamp of the last watch run
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import path from "node:path";
import { fetchWithRetry } from "../solana/http.js";

export const WATCH_LIST_KEY = "watch:list";
export const LAST_RUN_KEY = "watch:lastrun";
export const MAX_WATCHED = 10;
export const MAX_HISTORY = 30;
export const MAX_ALERTS = 20;
export const MAX_DOWNGRADES = 10;

export function watchKey(mint) {
  return `watch:${mint}`;
}

function filePath(key) {
  return path.join("state", "watch", `${key.replace(/[^a-zA-Z0-9-]/g, "--")}.json`);
}

async function fileGet(key) {
  try {
    const p = filePath(key);
    if (!existsSync(p)) return { ok: true, value: null };
    return { ok: true, value: JSON.parse(readFileSync(p, "utf8")) };
  } catch {
    return { ok: false, value: null };
  }
}

async function fileSet(key, value) {
  try {
    mkdirSync(path.dirname(filePath(key)), { recursive: true });
    writeFileSync(filePath(key), JSON.stringify(value));
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

async function restGet(url, token, key) {
  try {
    const { res, status } = await fetchWithRetry(
      `${url}/get/${encodeURIComponent(key)}`,
      { method: "POST", headers: { Authorization: `Bearer ${token}` } },
      { attempts: 2 }
    );
    if (status !== 200) return { ok: false, value: null };
    const data = await res.json();
    if (data?.result == null) return { ok: true, value: null };
    try {
      return { ok: true, value: JSON.parse(data.result) };
    } catch {
      return { ok: true, value: data.result };
    }
  } catch {
    return { ok: false, value: null };
  }
}

async function restSet(url, token, key, value) {
  try {
    const { status } = await fetchWithRetry(
      `${url}/set/${encodeURIComponent(key)}/${encodeURIComponent(JSON.stringify(value))}`,
      { method: "POST", headers: { Authorization: `Bearer ${token}` } },
      { attempts: 2 }
    );
    return { ok: status === 200 };
  } catch {
    return { ok: false };
  }
}

export function getStore() {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (url && token) {
    return {
      backend: "upstash",
      get: (key) => restGet(url, token, key),
      set: (key, value) => restSet(url, token, key, value),
    };
  }
  return { backend: "file", get: fileGet, set: fileSet };
}

export async function readWatchList(store) {
  const { ok, value } = await store.get(WATCH_LIST_KEY);
  return ok && Array.isArray(value) ? value : [];
}

export async function writeWatchList(store, list) {
  return store.set(WATCH_LIST_KEY, list.slice(0, MAX_WATCHED));
}

export async function readWatchEntry(store, mint) {
  const { ok, value } = await store.get(watchKey(mint));
  return ok && value && typeof value === "object" ? value : null;
}

export async function writeWatchEntry(store, entry) {
  return store.set(watchKey(entry.mint), entry);
}

export async function readLastRun(store) {
  const { ok, value } = await store.get(LAST_RUN_KEY);
  return ok && typeof value === "string" ? value : null;
}

export async function writeLastRun(store, iso) {
  return store.set(LAST_RUN_KEY, iso);
}
