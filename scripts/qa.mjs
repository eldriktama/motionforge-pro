import fs from "node:fs";
import assert from "node:assert/strict";

const html = fs.readFileSync("index.html", "utf8");
const content = fs.readFileSync("js/content.js", "utf8");
const app = fs.readFileSync("js/app.js", "utf8");
const worker = fs.readFileSync("cloudflare-worker/worker.js", "utf8");
const engine = fs.readFileSync("js/engine.js", "utf8");

const ids = [...html.matchAll(/\bid=["']([^"']+)["']/g)].map(m => m[1]);
const duplicates = ids.filter((id, i) => ids.indexOf(id) !== i);
assert.deepEqual([...new Set(duplicates)], [], `Duplicate HTML IDs: ${[...new Set(duplicates)].join(", ")}`);

for (const id of ["keyOpenRouter", "keyGemini", "keyCloudflareWorker", "btnSaveKeys", "btnTestOpenRouter", "btnTestGemini", "btnTestAIRouter", "btnTestCloudflareImage", "keyStatus", "animationMode"]) {
  assert(ids.includes(id), `Missing required API UI element: #${id}`);
}
for (const id of ["btnTestOpenRouter", "btnTestGemini", "btnTestAIRouter", "btnTestCloudflareImage", "btnSaveKeys"]) {
  assert(app.includes(`$("` + id + `").addEventListener`), `Missing app handler for #${id}`);
}
assert(content.includes("const OpenRouterAPI"), "OpenRouter client missing");
assert(content.includes("const GeminiAPI"), "Gemini fallback client missing");
assert(content.includes("const AITextRouter"), "AI provider router missing");
assert(content.includes("async chatJSON"), "Structured JSON fallback missing");
assert(content.includes("generativelanguage.googleapis.com/v1beta/models/"), "Gemini REST endpoint missing");
assert(worker.includes("@cf/black-forest-labs/flux-1-schnell"), "Cloudflare FLUX model missing");
assert(app.includes('storyboardDraft && storyboardDraft.topic === topic'), "Approved storyboard must flow into visual generation");
assert(app.includes('animationMode: state.animationMode'), "Animation mode must be persisted");
assert(app.includes('sc.imagePrompt'), "Scene-specific image prompts must be used");
assert(content.includes("const StoryboardDirector"), "Storyboard director missing");
assert(content.includes("uniqueVisuals.size"), "Storyboard uniqueness validation missing");
assert(engine.includes('P.animationMode === "full2d"'), "Full 2D mode selection missing");
assert(engine.includes('env.P.animationMode !== "static"'), "Hybrid character rig rendering missing");
assert(engine.includes('if (env.P.animationMode === "hybrid") this.drawFull2DStory'), "Hybrid procedural fallback missing");

const scriptPaths = [...html.matchAll(/<script[^>]+src=["']([^"']+)["']/g)].map(m => m[1].split("?")[0]);
for (const src of scriptPaths) assert(fs.existsSync(src), `HTML script source not found: ${src}`);

console.log(`Static QA passed: ${ids.length} unique IDs, ${scriptPaths.length} script assets, OpenRouter/Gemini/FLUX wiring, approved storyboard flow, and hybrid 2D rendering.`);
