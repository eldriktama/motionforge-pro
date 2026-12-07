# MotionForge Pro 4.0

Browser-based short-video motion graphics studio.

## Production flow

Topic → AI storyboard → script review/upload → visual generation (Cloudflare Workers AI · FLUX) or Pexels clips → music/SFX/voice-over → social captions → MP4 render.

## AI provider configuration

1. Deploy the repository to GitHub Pages.
2. Open the **API** tab in MotionForge.
3. Add an **OpenRouter API key** as the primary text-generation provider.
4. Add a **Gemini API key** as the automatic fallback provider. Gemini is used when OpenRouter is unavailable, returns an API error, returns empty content, or produces invalid/incomplete JSON.
5. Click **Simpan kunci**, then test each provider separately.
6. Add the Cloudflare Worker URL for FLUX image generation. FLUX is a separate image service and does not use either text API key.

API keys are stored in the browser's local storage. They are not committed to this repository. Never put API keys in source files or public GitHub commits.

### Gemini fallback model

The fallback currently uses `gemini-3.5-flash-lite` through the Gemini Developer API `generateContent` REST endpoint. Model availability, quotas, and free-tier eligibility are controlled by Google and may change.

## Cloudflare FLUX Worker

Deploy `cloudflare-worker/worker.js` as a Cloudflare Worker (for example, by pasting the file into the Cloudflare dashboard editor). Add a Workers AI binding named `AI`, set the `ALLOWED_ORIGIN` environment variable to the exact GitHub Pages origin, deploy the Worker, and paste its URL into MotionForge's API tab. This repository does not currently include a `wrangler.toml` file.

## Audio notes

Music recommendations link to external catalogs. Verify each track's license and attribution requirements, then upload the selected track in the Audio tab. Freesound is used for SFX discovery, not background music. Freesound results can be previewed and opened at their source pages; they are not automatically inserted as timeline audio clips. Procedural SFX and local music upload remain supported.

## Quality checks

The GitHub Actions workflow runs JavaScript syntax checks and static integration checks on pushes and pull requests. This cannot replace live browser tests: verify OpenRouter, Gemini fallback, Cloudflare FLUX, audio playback, and MP4 export with valid credentials in the deployed browser.
