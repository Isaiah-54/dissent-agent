// Vercel serverless entry — the same handler as the local dev server
// (src/server.js). Vercel routes every path to this function via
// vercel.json rewrites. Requires COINGECKO_API_KEY set in the Vercel
// project settings; the vault helper transport does not exist here.
import { handleRequest } from "../src/web/handler.js";

export default function handler(req, res) {
  return handleRequest(req, res);
}
