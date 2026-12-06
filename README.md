# MotionForge Pro 4.0

Research-first short-video production studio.

## Production flow
Topic → Deep Research (Gemini Google Search grounding) → Storyboard → Script review/upload → Music recommendation & upload → Freesound SFX discovery → Visual preview → Social captions → Render.

## Setup
1. Deploy the repository to GitHub Pages.
2. Open the API tab and add a Gemini API key.
3. Add the Cloudflare Worker URL for FLUX image generation if you use generated image assets.
4. Add a Freesound API key to search and preview SFX assets.
5. Research a topic, inspect its sources, create a storyboard, then edit/paste/upload the final script before generating the visual preview.

## Audio notes
Music recommendations link to external catalogs. Verify each track's license and attribution requirements, then upload the selected track in the Audio tab. Freesound is used for SFX discovery, not background music. Freesound search results can be previewed and opened at their source pages; they are not yet automatically inserted as timeline audio clips. Existing procedural SFX and local music upload remain supported.

## QA
Run `node --check` on each JavaScript file. Browser-level testing with real Gemini, Cloudflare, and Freesound credentials is required before production use.
