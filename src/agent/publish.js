// Publish a verdict: save it as a shareable note (markdown + JSON) under
// verdicts/. The web server serves these at /verdict/<file>, so a verdict
// is a link the user can share — the dissent is on the record.
//
// On a read-only filesystem (Vercel serverless) the write fails; the
// verdict still renders in the response, and the shareable link re-runs
// the same investigation live instead. persisted reports which happened.
import { writeFileSync, mkdirSync } from "node:fs";
import { renderVerdict } from "./verdict.js";

export function publishVerdict(verdict) {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const slug = (verdict.figures?.symbol || verdict.mint.slice(0, 8)).toLowerCase();
  const file = `${slug}-${stamp}`;
  const md = `# Dissent verdict — ${verdict.figures?.name ?? verdict.mint}\n\n${renderVerdict(verdict)}\n`;
  try {
    mkdirSync("verdicts", { recursive: true });
    writeFileSync(`verdicts/${file}.md`, md);
    writeFileSync(`verdicts/${file}.json`, JSON.stringify(verdict, null, 2));
    return { file, url: `/verdict/${file}`, persisted: true };
  } catch {
    return { file, url: `/investigate?mint=${verdict.mint}`, persisted: false };
  }
}
