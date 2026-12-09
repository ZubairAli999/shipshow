# Decisions and open questions

## Decided (2026-12-03)

| # | Decision |
|---|---|
| D1 | ShipShow is a separate product, not part of ClearNest. |
| D2 | Runs in Claude Code first, then Codex, then Cursor. |
| D3 | Input: a project folder, an image, or both. |
| D4 | The agent detects type, purpose, industry and audience by itself. |
| D5 | Outputs per project: 1 post video (1:1 or 4:5), 1–2 reels (9:16), 1 image, captions. |
| D6 | The post is a short video, not a still image (the still is a separate output). |
| D7 | The user posts manually in v1. No social logins. |
| D8 | Everything renders on the user's own computer. |
| D9 | 82 types (70 code + 12 image/document) covered by 16 scenes. |
| D10 | The AI decides content; the renderer is deterministic; `storyboard.json` is the contract. |

## Decided in Phase 0 and the build (2026-12-08)

| # | Decision |
|---|---|
| D11 | Reels: walkthrough 20–30 s, optional teaser 10–15 s (rendered at 12 s). |
| D12 | Renderer: our own Three.js page in headless Chrome + FFmpeg. Free, no network, no telemetry. Remotion (licence limits) and HyperFrames (goes online even with telemetry off) were tried and not chosen; either can be added later as an option because the storyboard doesn't depend on the renderer. |
| D13 | Packaging: a committed, pre-built bundle in `agent-plugins/claude-code/server/`. Codex and Cursor use the same bundle. |
| D14 | Chrome: use the installed Chrome or Edge; download Chrome headless shell only if neither exists. FFmpeg: use one that is installed, else download a pinned build. Both downloads go to `~/.shipshow` and only after the user agreed (the `setup` tool). |
| D15 | Music is generated in code; no music files are bundled. Fonts: Inter and JetBrains Mono (OFL). Icons: Lucide (ISC). |
| D16 | New MCP tools: `view_images` (agents that can't open image paths), `save_captions` (writes only into a render folder), `setup` (the only network use). |
| D17 | Image-only input writes to `~/ShipShow/<name>-<date>/`, because there is no project folder to write into. |
| D18 | Type E is called "Product render" (it covers product photos and 3D renders). |
| D19 | Auto screenshots (`capture_screenshots`): only apps already running on this computer (localhost), page visits only (only GET/HEAD/OPTIONS requests from any part of the page, service workers off, pages that redirect elsewhere are skipped), internet requests and WebSockets blocked unless the user allows them, files only in `shipshow-output/screenshots/`. ShipShow never starts the app itself; the agent may, with the user's permission. |

## Defaults used for the doc-review questions (to confirm)

These came up when reviewing the docs. The build uses these defaults; each can be changed later.

| # | Question | Default used |
|---|---|---|
| B1 | A type lists two scenes ("S1 or S3"): which one? | the first one is the type's scene; the others are in `alsoFits`. The agent may use an `alsoFits` scene or any other only if the user asks (`userProvided: ["scene"]`) |
| B2 | Who writes the text a fallback scene shows? | nobody new: fallbacks reuse texts already in the storyboard (name, pitch, features). No extra fields |
| B3 | How much may the agent reword a source sentence? | shortening and light rewording are fine if the meaning stays the same and `sources` points to the original. No new facts |
| B4 | Is anything shared with ClearNest? | no (D1) |

## Open: need the user's answer

Each has a default that the docs currently use.

| # | Question | Default (to confirm) |
|---|---|---|
| Q1 | What exact 3D look do you want? An example reel or post would help. | the styles in SCENES.md: rotating devices, floating cards, light sweeps |
| Q2 | Reel length and music? | 20–30 s walkthrough + 10–15 s teaser; royalty-free music, can be turned off |
| Q3 | Caption languages? | English only in v1 |
| Q4 | Can the user ask for changes after the first result? | yes: edit loop through `storyboard.json` |

## Phase 0 research

| # | Question | Status |
|---|---|---|
| R1 | Remotion licence terms for ShipShow's users. | done: free only for teams up to 3 → own renderer (D12) |
| R2 | WebGL in headless rendering on Windows, macOS, Linux. | Windows done (ANGLE d3d11, hardware). macOS (`metal`) and Linux (`vulkan`, SwiftShader fallback) **still to test** |
| R3 | Render time (target: full set under 3 minutes). | done: about 65–75 s on Windows with a GPU |
| R4 | Packaging. | done: committed bundle (D13) |
| R5 | Plugin, skill and MCP formats for Claude Code, Codex and Cursor. | done: see [PHASE0-NOTES.md](PHASE0-NOTES.md) |
| R6 | Music and font licences. | done (D15) |
| R7 | Current video limits (length, size, ratio) for LinkedIn, Facebook, Instagram, YouTube Shorts and WhatsApp Status. | **open**: outputs are short H.264/AAC MP4s at 1080 px wide, which every platform accepts today, but the limits and safe zones should be checked against current platform rules |

## Later

| # | Question |
|---|---|
| L1 | Free vs paid product? |
| L2 | Auto-posting: which platforms, and is API access possible? |
| L3 | Auto screenshots by running the user's app: safe enough? |
