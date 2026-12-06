# MotionForge Pro 4.0.2

## Voice-over workflow
- Restored a clear external-AI VO workflow in the Audio tab: copy or download the approved narration, generate speech in a separate AI voice service, then upload the resulting audio.
- Added an in-app audio preview for uploaded/generated VO.
- Uploaded VO is stored in IndexedDB under a unique asset key and restored after reloading or reopening a project on the same browser/device.
- VO timing, trim, and scene/caption speech-sync settings are saved with the project.
- Retained manual microphone recording as an optional fallback.
- Added a 120 MB upload guard for VO files.

## Gemini
- Removed the retired `gemini-2.0-flash` fallback from the script-generation model list.

## Compatibility notes
- Binary VO audio is stored locally in the browser's IndexedDB. A project JSON export stores VO metadata, not the binary audio file; moving a project to another browser/device requires uploading the VO file again.
- Browser-level playback/rendering and live Gemini API calls still require testing in the deployed environment with the user's API key and browser.
