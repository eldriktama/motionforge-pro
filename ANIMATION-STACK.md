# MotionForge Pro — 2D animation stack

## Selected production path

MotionForge is a static browser app whose renderer must produce the same image when previewing, scrubbing, or exporting an MP4 frame. For that reason the current renderer remains deterministic Canvas 2D rather than being replaced wholesale by a non-seekable animation player.

The default mode is **Hybrid 2D**:

1. The storyboard director creates a distinct setting, visual beat, camera instruction, action, and background-art prompt for every scene.
2. Cloudflare FLUX generates a clean 2D background/prop illustration for each scene (no generated people or lettering).
3. One recurring vector mascot is drawn separately and animated over the illustration. Its acting is selected from scene action, narration, and beat cues.
4. If an image request fails or no image is available, the renderer falls back to a topic-aware procedural 2D set and still draws the animated mascot.
5. The approved storyboard is passed through to visual generation; the app must not silently replace it with a second, unrelated script.

## Open-source projects evaluated

- [OpenBone](https://github.com/UXCentury/open-bone) — MIT-licensed 2D skeletal animation system with bones, weighted meshes, IK, physics, audio, lip-sync, browser runtimes, and video export. This is a strong candidate for a future advanced rig editor. It is not a drop-in asset: MotionForge would need an authored .obone character, a tested runtime bridge, deterministic frame seeking, and export integration before bundling it.
- [Rigby2D](https://rigby2d.com/) — free/open-source skeletal animation editor with layered-art auto-rigging, mesh deformation, physics, lip-sync, and multiple runtimes. Its public beta and evolving format make it better to evaluate separately before relying on it in the production renderer.
- [Kenney Platformer Characters](https://kenney.nl/assets/platformer-characters) and [Kenney New Platformer Pack](https://kenney.nl/assets/new-platformer-pack) — CC0 2D game assets. They are useful for pixel/platformer looks, but their game-sprite aesthetic does not match MotionForge's editorial cartoon style, so they are not mixed into the default art direction.

## Licensing and integration rule

Do not bundle an external character, sprite sheet, runtime, or animation file until its exact source, license, redistribution terms, and browser/export compatibility have been checked. Prefer CC0, MIT, or Apache-2.0 assets for a distributable build. Keep each asset's source and license alongside the asset.
