# MotionForge Pro 3.0 — production pipeline repair

## Gemini-first generation
- Storyboard generation now requires a valid Gemini API key; it no longer falls through to Wikipedia or a generic template.
- Text models are tried in a documented fallback order and the real API error is surfaced to the user.
- Gemini Image generation is the default visual source. Failed image requests are shown per scene and are not silently replaced with Wikimedia/Openverse/stock images.
- Added separate **Test Gemini Text** and **Test Gemini Image** actions.
- Each project generates a protagonist reference sheet first; scene image prompts include shot and action instructions and use the reference image as visual conditioning.
- Generated image binaries are stored in IndexedDB for recovery on the same browser/device.

## Animation
- Added a time-based procedural 2D vector character rig to the Canvas engine.
- Includes articulated arms and legs, walk cycle, body bounce/breathing, gestures, blinking, facial features, and scene/action-aware movement.
- Added a global animation toggle and per-scene shot/action fields.
- Preview and export use the same deterministic render engine.

## Audio
- Corrected the Lyria 3.5 request to use the Gemini Interactions API, API revision header, audio response format, and stateless request.
- Parses audio from both `output_audio` and `steps[].content[]` response forms, uses returned MIME type, decodes for preview/render, and offers download.
- Stores generated Lyria audio in IndexedDB for same-browser recovery.
- Procedural SFX remain clearly identified as procedural rather than AI-generated.

## Persistence and diagnostics
- Added IndexedDB asset storage for generated images, character reference, and Lyria music.
- Project JSON stores asset references and metadata. Binary assets are not yet bundled into portable JSON exports.
- Updated UI copy to remove the misleading promise of automatic free Wikipedia/stock fallback.

## Verification
- All JavaScript files pass `node --check`.
- Static HTML check found no duplicate IDs; one selector (`btnEndTry`) is intentionally inserted dynamically by the skill-preview UI.
- Gemini Image and Lyria live requests still require the user's own API key, model access, quota/billing, and browser CORS/network availability; those external calls cannot be certified without the user's credentials.

## Known limitations
- The procedural vector character is a generic overlay, not an automatically rigged version of the protagonist depicted inside each generated background image.
- The character reference sheet guides image consistency but cannot guarantee pixel-perfect identity across all generated shots.
- For public deployment, move API requests behind a backend/serverless proxy. A key stored in a static browser app can be inspected by visitors.
- Portable project export does not yet embed the IndexedDB binary assets.
