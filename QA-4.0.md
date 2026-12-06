# MotionForge Pro 4.0 QA report

Date: 2026-12-07

## Passed
- `node --check` passed for all `js/*.js` and `cloudflare-worker/worker.js`.
- HTML parsed with Python's HTMLParser.
- No duplicate HTML IDs detected.
- New pipeline controls are present: research, storyboard, script upload/apply, music links, SFX search/results.
- ZIP integrity test passed.
- Theme label is no longer injected as a default hook kicker.
- GitHub skill search now checks the dedicated topic and broader motion/animation repository queries; only validated JSON skill manifests are accepted and no repository code is executed.

## Not verified / limitations
- Browser-level smoke test could not complete in the execution environment (`ERR_BLOCKED_BY_ADMINISTRATOR` when opening the local test server).
- Gemini Deep Research requires a valid user API key and Google Search grounding access; live API response not tested here.
- Freesound search requires a valid API key; live API response and preview CORS not tested here.
- Cloudflare FLUX, media search, MP4 render, and browser audio require the user's deployed endpoints and device; not live-tested here.
- Free Music Archive does not provide a stable public search API for this app. Music Director therefore recommends mood and opens catalog searches; the user checks license and uploads the chosen track.
- Freesound results currently support search, preview and source/license inspection. Downloaded external SFX are not yet inserted as audio clips on the render timeline; existing procedural SFX remain active.
- The existing 2D renderer is still the procedural Canvas renderer inherited from 3.4, not a full bone-rig animation runtime. This 4.0 package focuses on the requested production pipeline and does not claim that a true skeletal rig has been integrated.
