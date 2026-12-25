# Cedar Hollow verification

**Local build and acceptance checks passed.** [Launch instructions](README.md) · [Credits](CREDITS.md)

## Phase ledger

| Phase | Result and evidence |
| --- | --- |
| Gameplay systems | Seven Node tests passed with `npm test`. A solo driver cut a full 80 m swath of ripe wheat for 240 bu, reversed to the lineup, loaded the wagon and then the semi, drove to the grate and sold for $2,400. A separate real WebSocket test used the direct combine to semi route. |
| Multiplayer and saves | Two sessions joined the same room, worked one row, saw identical paused snapshots and rejected a third client. The 450th tick produced the autosave. Leave and process restart restored field, positions, grain and totals. A separate test ran the remaining growth time after reload and verified the first ripe tick. Empty and paused clocks did not advance. |
| AAA graphics review | Inspected [chase](artifacts/chase.png), [cab](artifacts/driver.png), [harvest](artifacts/harvest.png) and [split-screen](artifacts/couch.png) screenshots. Reframed chase and extended stubble visibility. In-cab wheel, tool articulation and tipping were also rendered in an isolated harness. Trailer orientation follows the towing vehicle rigidly. |
| UI | [Title](artifacts/menu.png), [showroom](artifacts/showroom.png), [pause](artifacts/pause.png), [phone](artifacts/phone.png), [portrait](artifacts/portrait.png) and [touch co-op](artifacts/phone-coop.png). Fixed wrapping of the landscape menu and adjusted narrow touch layouts. For two people use landscape. |
| Debug/profile | `npm run inspect:canvas` sampled 4,096 opaque pixels, 302 color buckets and a 255 channel range in a 1280 × 720 drawing buffer. No console or page errors. [Inspector output](artifacts/canvas-inspection/desktop.json). |
| QA/release | `npm run build` and the separate Cloudflare build passed. `npm run test:browser` passed both Chrome tests. After the phone layout adjustment, the expanded phone test passed including independent camera selection. Dist is about 13 MB. Test saves were separate from the default farm. |
| Hosting | Trusted loopback HTTPS/WSS, Node backup to a temporary HTTPS receiver, and the Worker running locally with emulated R2 passed. The Worker served the page, rejected missing authorization with 401, accepted a PUT with 204 and returned matching JSON on GET. No public deployment or live R2 or tunnel test. |

The physics engine uses a kinematic bicycle model with steering limits, braking and load. Its timestep is 1/30 second. Each collider consists of overlapping footprint discs tested against vehicles, buildings and map edges. At maximum speed vehicles travel under 0.47 m per tick. The working footprint is sampled on a 2 m grid, so diagonal boundaries are stepped. Stones block cultivation on their plots and signs are decorative.

## Hardware and performance

All browser checks used automated Chrome on macOS. The gamepad tests supplied simulated standard Gamepad API values for solo, keyboard plus one pad and two pads in reversed discovery order. They checked driving, lowering, independent cameras, controller pause, keyboard resume, a P2 supply purchase and a test drive. Chrome emulated touch viewports at 844 × 390 and 390 × 844. **No physical controller or phone combinations were tested.** Windows, Android hardware, two physical LAN devices, controller mappings outside the standard API and sustained mobile frame rates remain unverified.

With `?profile` at 1280 × 720, Chrome logged 36 FPS during an early sample and 60 FPS during later samples including split-screen. The split views shared one scene and shadow map. The run saw roughly 550–665 draw calls and 2.1–2.6 million triangles across sampled frames including shadows. These are short local samples. The counters clamp long stalls to 250 ms. Distant GLBs, instanced crops, tree impostors and adaptive resolution limit work. Long sessions with large planted areas and a full fleet on lower-end phones remain the main performance risk.

The local host package audit after compatible upgrades reported 13 low and three moderate dependency findings through Colyseus authentication dependencies. npm proposed a breaking downgrade for the remaining findings. No OAuth or third-party login flow is enabled.

## External asset sourcing and audio

Chosen sources for hero/player and equipment include public/vehicles/tractor.glb, combine.glb, drill.glb and cultivator.glb. The world/sky/background uses licensed buildings, trees and sky. Materials/textures/decals combine licensed soil and meadow surfaces with custom signs and machinery paint. The title uses original ImageGen art, an SVG emblem, Lucide icons and OFL fonts. The requested downloadable models provided the working asset rig and licensed detail. Full author, source, license and modification lists are in the credits.

The audio generator workflow covered UI feedback, machinery and ambience. This build uses original synthesis, with a click envelope for menus, hydraulic cues for switching tool height and a looping public/assets/audio/diesel.wav made by scripts/diesel.js. Speed drives pitch and level, two engines pan left/right and pause or exit fades the engines. No dialogue. Audio playback quality was not evaluated on physical speakers.

## Skill-loading ledger and reference ledger

Local skills under `~/.agents/skills/threejs-*/` were loaded for game-director, gameplay-systems, aaa-graphics-builder, game-ui-designer, debug-profiler, qa-release, 3d-generator, image-generator and audio-generator. The built-in image generator produced the title. The 3D generator intake guidance informed use of downloaded models. Cloudflare, cf-cli and workers-best-practices guided optional packaging.

Reference files read from the respective skills' references folders include gameplay-workflows, physics-engine-selection, new-game-definition-of-done, visual-scorecard, implementation-blueprint, model-recipes, render-recipes, UI patterns, debug-profile-checklists, qa-release-checklists, api-notes, threejs-integration, image-generator-workflows and audio-workflows. Checklists covered game quality, visual scorecard, HUD readability, responsive layout, mobile input, profiling, visual verification, playtesting and release.

Credential probe output recorded only presence flags.

```
TRIPO_API_KEY=SET
GEMINI_API_KEY=SET
ELEVENLABS_API_KEY=SET
```

## Visual scorecard

Internal assessment on a 0–3 scale. The initial project folder was empty.

| Category | Score | Evidence |
| --- | --- | --- |
| Art direction | 2 | Daylight farmland and coordinated signs, colors and typography |
| Hero/player | 3 | Animated licensed rigs, driver, cab instruments, wheel and hydraulics |
| Obstacles/enemies | 2 | Stones, fences, buildings and other rigs |
| Rewards/interactables | 2 | Growing grain, bins, tipping pit, sale and purchase feedback |
| World/environment | 2 | Woodland, hills, roads, barns and turning windmill |
| Materials/textures | 2 | PBR vehicles, real soil and sky, crop and road variation |
| Lighting/render | 2 | Sun, environment reflections, contact shadows and distance haze |
| VFX/motion | 2 | Moving tools, spray, dust and grain transfer |
| UI/HUD | 2 | Per-seat maps, stock, speed and input hints |
| Performance evidence | 2 | Desktop renderer counters and emulated phone checks |

Average 2.1 out of 3. No automatic failures observed in the captured acceptance paths. This is a playable build with simplified physics and stylized landscape elements. Further realism work would focus on trailer articulation, finer soil transitions and sustained profiling on mobile GPUs.

## M2 Pro texture and rendering follow-up

Chrome reported Apple M2 Pro through ANGLE Metal. The before and after tests used a 2560 × 1440 viewport at device pixel ratio 2, a production build, and fresh temporary saves. These are short samples with the same input sequence in each build.

| Scenario | Before | Optimized | Frames above 25 ms |
| --- | --- | --- | --- |
| Two tractors cultivating and drilling | 59 FPS | 60 FPS | 10 of 417 → 1 of 426 over about 7.1 s |
| Solo combine harvesting | 37 FPS | 60 FPS | 103 of 159 → 0 of 259 over about 4.3 s |

Harvest 95th-percentile frame time fell from 33.4 ms to 16.8 ms. A stationary split-screen frame went from 2.64 million triangles and 690 draw calls to 1.60 million triangles and 553 calls. The optimized build uses compressed mipmaps for the resized landscape textures, local detail levels by camera, and a shared shadow map updated roughly 30 times per second when vehicles move. In the measured viewport it rendered the 3D scene at 1909 × 1073 solo or 1686 × 948 in split-screen. The HUD kept the full browser resolution. The world can look softer at high display resolutions.

The replaced standalone maps dropped from 1,527,597 bytes to 785,650 bytes including the new baked stubble texture. The existing machinery GLBs already use compressed textures; their textures stayed at source resolution. [Before co-op](artifacts/texture-optimization/before-wide-coop-working.png) · [After co-op](artifacts/texture-optimization/final-wide-coop-working.png) · [After harvest](artifacts/texture-optimization/final-wide-harvest.png)
