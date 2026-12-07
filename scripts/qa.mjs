import fs from "node:fs";
import assert from "node:assert/strict";

const html = fs.readFileSync("index.html", "utf8");
const content = fs.readFileSync("js/content.js", "utf8");
const app = fs.readFileSync("js/app.js", "utf8");
const worker = fs.readFileSync("cloudflare-worker/worker.js", "utf8");

const ids = [...html.matchAll(/\bid=["']([^"']+)["']/g)].map(m => m[1]);
const duplicates = ids.filter((id, i) => ids.indexOf(id) !== i);
assert.deepEqual([...new Set(duplicates)], [], `Duplicate HTML IDs: ${[...new Set(duplicates)].join(", ")}`);

for (const id of ["keyOpenRouter", "keyGemini", "keyCloudflareWorker", "btnSaveKeys", "btnTestOpenRouter", "btnTestGemini", "btnTestCloudflareImage", "keyStatus"]) {
  assert(ids.includes(id), `Missing required API UI element: #${id}`);
}
for (const id of ["btnTestOpenRouter", "btnTestGemini", "btnTestCloudflareImage", "btnSaveKeys"]) {
  assert(app.includes(`$(" ${id}").addEventListener`.replace("$(", "$(").replace(" ", "")) || app.includes(`$(" ${id}")`.replace(" ", "")), `Missing app handler/reference for #${id}`);
}
assert(content.includes("const OpenRouterAPI"), "OpenRouter client missing");
assert(content.includes("const GeminiAPI"), "Gemini fallback client missing");
assert(content.includes("const AITextRouter"), "AI provider router missing");
assert(content.includes("async chatJSON"), "Structured JSON fallback missing");
assert(content.includes("generativelanguage.googleapis.com/v1beta/models/"), "Gemini REST endpoint missing");
assert(worker.includes("@cf/black-forest-labs/flux-1-schnell"), "Cloudflare FLUX model missing");

const scriptPaths = [...html.matchAll(/<script[^>]+src=["']([^"']+)["']/g)].map(m => m[1].split("?")[0]);
for (const src of scriptPaths) assert(fs.existsSync(src), `HTML script source not found: ${src}`);

console.log(`Static QA passed: ${ids.length} unique IDs, ${scriptPaths.length} script assets, OpenRouter/Gemini/FLUX wiring.`);
