# Architecture

## 1. Overview

```
 ┌───────────────────────── User's computer ─────────────────────────┐
 │                                                                    │
 │  Claude Code / Codex / Cursor                                      │
 │   └─ ShipShow skill (SKILL.md, based on AGENT-WORKFLOW.md)         │
 │        │  the AI model reads signals, picks labels + content       │
 │        ▼                                                           │
 │  ShipShow MCP server  (Node, stdio, one bundled file)              │
 │   ├─ scan_project        → safe signals from the folder            │
 │   ├─ view_images         → images for the model to look at         │
 │   ├─ capture_screenshots → real screenshots of the running app     │
 │   ├─ list_scenes         → scenes, types, labels, icons, limits    │
 │   ├─ validate_storyboard                                           │
 │   ├─ render              → post, reels, image                      │
 │   ├─ save_captions       → captions.md                             │
 │   └─ setup               → one-time download (asks first)          │
 │        │                                                           │
 │        ▼                                                           │
 │  Renderer: Three.js page in headless Chrome → JPEG frames → FFmpeg │
 │        │                                                           │
 │        ▼                                                           │
 │  shipshow-output/<name>-<date>/  post · reels · image · captions   │
 └────────────────────────────────────────────────────────────────────┘
```

**Split of work:**
- The **AI model** (inside the user's agent) understands the project, chooses labels and content, writes the storyboard and the captions. No extra API key is needed: it uses the agent the user already has.
- The **MCP server** does safe file scanning, validation, rendering and file writing. It has no AI inside and makes no decisions about content.

## 2. Repo layout

```
shipshow/
  packages/
    shared/          storyboard schema (zod), label tables, scene metadata, timelines, theme, validation
    scanner/         scan_project: safe file signals, deny list, image sizes, git facts
    renderer/
      src/web/       the page: Three.js stage, 16 scenes, devices built in code, DOM text overlay
      src/node/      Chrome/FFmpeg lookup + setup, local page server, frame capture, music synth, render()
    mcp-server/      MCP tools (handlers.ts) and server wiring (index.ts, bin.ts)
  agent-plugins/
    claude-code/     .claude-plugin/plugin.json, .mcp.json, skills/shipshow/SKILL.md, server/ (built)
    codex/           README (config.toml snippet) + skill copy
    cursor/          README (mcp.json snippet) + skill copy
  .claude-plugin/marketplace.json   lets Claude Code install the plugin from this repo
  assets/
    fonts/           Inter, JetBrains Mono (OFL) + LICENSES.md
    icons/           Lucide licence + LICENSES.md (icons are embedded at build time)
    music/           LICENSES.md only: music is generated in code
  scripts/           build-web.mjs, build-plugin.mjs, dev-render.mjs
  docs/
```

## 3. MCP tools

| Tool | Input | Output | Notes |
|---|---|---|---|
| `scan_project` | `path` and/or `image` | tree, manifests, README with line numbers, README code blocks, docs headings, candidate images (scored, with sizes), colours with sources, licence, git facts, `deniedCount` | enforces the deny list; read-only. Image-only input reads nothing else |
| `view_images` | `root`, `paths` (≤ 8) | the images as MCP image content (large ones downscaled with FFmpeg) | same deny list and root containment as the scanner; SVGs are returned as text |
| `capture_screenshots` | `root`, `url` (localhost only), optional `paths` (≤ 6), `devices` (desktop 1440×900, mobile 390×844 @3×), `allowExternal` | saved screenshots (`shipshow-output/screenshots/…`), skipped pages, blocked internet hosts | only page visits: no clicks, typing, logins or form posts; only GET/HEAD/OPTIONS requests leave the page (a POST from the app's own scripts is blocked too); service workers are off; links like logout/sign_out/delete are never followed; a page that redirects elsewhere or does not load is skipped with the reason; 15 s per browser call, 4 minutes in all; WebSockets to other hosts are blocked (except from web workers); requests to the internet are blocked unless the user allowed them; writes only into `shipshow-output/screenshots/`. The app must already run; the agent starts it only with the user's permission |
| `list_scenes` | none | 16 scenes (needs, fallback), 82 types, purposes with CTA presets, industries, audiences, moods, icon names, length limits | helps the agent choose |
| `validate_storyboard` | storyboard object | `ok`, errors, warnings | rules in [STORYBOARD.md](STORYBOARD.md) §2 |
| `render` | storyboard object | output folder, files with sizes and durations, warnings, fallbacks used | long-running (1–3 min); sends MCP progress notifications. Refuses invalid storyboards. If Chrome or FFmpeg is missing it returns what must be downloaded |
| `save_captions` | `outputDir`, `markdown` | the written path | writes only `captions.md`, only into a folder that `render` created |
| `setup` | `confirm` | ready or what is missing | downloads only with `confirm: true`, which the skill sends only after the user agreed. The only network use |

`view_images` exists because not every agent can open an image from a file path, but all of them can show MCP image content to the model.

## 4. Tech choices

| Need | Choice | Why |
|---|---|---|
| Video from code | **own renderer**: Three.js page in headless Chrome (puppeteer-core), frames → FFmpeg | free, no licence limits, no network or telemetry; see [PHASE0-NOTES.md](PHASE0-NOTES.md) for the comparison with Remotion and HyperFrames |
| 3D | **Three.js** | each frame is a pure function of time, so rendering is deterministic and can be split across workers |
| Text | DOM overlay in the same page | real fonts, exact line fitting, sharp text |
| Music | synthesised in code (pad, bass, arpeggio, drums per mood) | no licences to track |
| Schema | **zod** 4 | one source for types and validation |
| MCP | official MCP TypeScript SDK | works with all three agents |
| Bundling | esbuild | one-file server, one-file page |
| Language | TypeScript (strict, `noUncheckedIndexedAccess`) | |

Remotion stays an option for later ([DECISIONS.md](DECISIONS.md) D12); nothing in the storyboard depends on the renderer.

## 5. Rendering

- **Chrome:** `SHIPSHOW_CHROME` (absolute path), else the installed Chrome or Edge, else Chrome headless shell downloaded by `setup` into `~/.shipshow/browsers`. An installed browser that fails to start (snap Chromium, missing libraries) is remembered in `~/.shipshow/state.json` and skipped, so `setup` offers the download; delete that entry to try it again. `--no-sandbox` is used only when running as root on Linux.
- **FFmpeg:** `SHIPSHOW_FFMPEG` or `FFMPEG_PATH` (absolute paths), else `~/.shipshow/ffmpeg` (only once verified), else `ffmpeg` on PATH, else downloaded by `setup` (ffmpeg-static release b6.1.1). PATH is searched by ShipShow itself, never in the current folder (the user's project) or relative PATH entries. The download is checked (complete gzip, size, SHA-256 where pinned, runs `-version`), then renamed into place and marked verified.
- **Writes:** output folders must stay inside the project after links are followed (`~/ShipShow` for image-only input), and no file is written through a link. If a render fails, the output folder it created is removed.
- **GL:** hardware WebGL through ANGLE (`d3d11` on Windows, `metal` on macOS, `vulkan` on Linux) with the high-performance GPU; if the page reports a GL error the render is retried with SwiftShader (software).
- **Isolation:** the page is served from `127.0.0.1` on a random port. The server serves only the built page and the image files named in the validated storyboard. All other requests from the page are blocked, so rendering never touches the network.
- **Speed:** frames are split across workers, one Chrome process each (screenshots inside one Chrome process run one at a time). Default workers: `min(4, floor(cpus / 3))`. JPEG frames (q93) → libx264 High, CRF 18, yuv420p, AAC 192k, `+faststart`.
- **Time:** the full set (4:5 post 12 s + 24 s walkthrough + 12 s teaser + image) renders in about 65–75 s on the development laptop (Windows, NVIDIA GPU). Target was under 3 minutes.
- Device models are built from code (rounded boxes), not downloaded, so no model licences are needed.

## 6. Packaging

- Plugins get no build step on install, so `npm run build` writes a **committed bundle**: `agent-plugins/claude-code/server/index.mjs` (MCP server + renderer Node code, about 3.7 MB), `server/web/` (page, fonts) and `server/licenses/` (all third-party licences, with a list in `THIRD-PARTY.md`).
- Codex and Cursor point their MCP config at the same `server/index.mjs` and get a copy of the same `SKILL.md`.
- The only runtime requirement is Node.js 20+.

## 7. Privacy

See [AGENT-WORKFLOW.md](AGENT-WORKFLOW.md) §2. Enforced in code in `packages/scanner` (deny list, root containment through realpath) and reused by `view_images`, validation and the page server; repeated in the skill text. Covered by tests. No telemetry.
