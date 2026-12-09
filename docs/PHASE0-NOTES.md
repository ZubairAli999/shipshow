# Phase 0 notes: verified facts

Checked on 2026-12-08. Test machine: Windows 11, 12 CPU threads, 32 GB RAM, NVIDIA Quadro T1000 + Intel UHD, Node 26.13, Chrome 158.

Trial code lived in `spikes/phase0/` (throwaway, not in the repo; `index.html` was the test scene, `render-own.mjs` the capture script).

## 1. Renderer (R1, R2, R3)

### Remotion licence
Free for individuals, non-profits and organisations of up to 3 people. Larger companies need a paid company licence (from $25 per seat per month). The licence will change in Remotion 5.0 (details not published). Sources: [licence FAQ](https://www.remotion.dev/docs/license/faq), [pricing](https://www.remotion.dev/docs/license/pricing).

ShipShow's users run the renderer, so many of them would need a Remotion licence. **Remotion is not used.**

### Trial: the same 20 s, 1080×1920 3D scene rendered two ways

The scene is a Three.js laptop built from rounded boxes, typed terminal text and feature cards. Every frame is drawn from the time alone.

| | Own renderer (Three.js + puppeteer-core + FFmpeg) | HyperFrames 0.10.10 |
|---|---|---|
| Licence | MIT / Apache-2.0 / FFmpeg (LGPL/GPL binary, run as a separate program) | Apache-2.0 |
| Result | correct, 600 frames in 67 s on one Chrome page (112 ms per frame) | correct, identical frames, 45 s with 4 Chrome workers |
| Network | none (every request logged; only `127.0.0.1`) | checked for updates and skills online, **even with telemetry turned off** |
| Telemetry | none | on by default; `HYPERFRAMES_NO_TELEMETRY=1` turns sending off |
| Other | needs FFmpeg | needs FFmpeg **and** FFprobe; writes `~/.hyperframes/` (with an anonymous id); docs say it fetches Google Fonts for some font weights |

**Decision: ShipShow uses its own renderer.** It's free for every user, never goes online and has no telemetry, so it meets the "local only" rule. It also needs fewer dependencies. Scenes are pure functions of time, so another engine (Remotion or HyperFrames) can be added later for users who want one.

### WebGL in headless Chrome (R2)
- Windows: `--use-angle=d3d11` works with new headless Chrome and the real GPU.
- Fallback for machines without a usable GPU: `--use-angle=swiftshader --enable-unsafe-swiftshader` (software, slower).
- macOS and Linux: not tested yet (no machine). Use `--use-angle=metal` on macOS. On Linux, try `--use-angle=vulkan` first, then SwiftShader.

### Render time (R3)
- 112 ms per frame on one page at 1080×1920 (screenshot capture, JPEG frames piped into FFmpeg).
- The full set is about 24 s walkthrough + 12 s teaser + 12 s post, roughly 1,450 frames. On one page that's about 2.7 minutes.
- With 3 parallel Chrome pages (HyperFrames reached 1.5× faster with 4), the target of **under 3 minutes** has room to spare.

## 2. Chrome and FFmpeg for users

- **Chrome:** use Chrome or Edge if installed (Edge ships with every Windows). Otherwise, on first run, download `chrome-headless-shell` with `@puppeteer/browsers` (about 100 MB), after telling the user.
- **FFmpeg:** use `ffmpeg` on PATH if present. Otherwise, on first run, download a static build (the same `ffmpeg-static` release builds, about 30 MB compressed), after telling the user.
- Both go to a ShipShow cache folder in the user's home, never into the project.

## 3. Agent formats (R5)

### Claude Code (confirmed in the official docs)
- Manifest: `.claude-plugin/plugin.json`. Only `name` is required.
- Skill: `skills/shipshow/SKILL.md`. Plugin skills are namespaced, so the command is **`/shipshow:shipshow`**, not `/shipshow`.
- MCP server: `.mcp.json` at the plugin root, or `mcpServers` in `plugin.json`. Use `${CLAUDE_PLUGIN_ROOT}` in `command` and `args`. Tool names appear as `mcp__plugin_shipshow_shipshow__<tool>`.
- Install from git: a `.claude-plugin/marketplace.json` at the repo root, then `/plugin marketplace add <owner/repo>` and `/plugin install shipshow@<marketplace>`.
- Local test: `claude --plugin-dir <path>`. Validate: `claude plugin validate <path>`.
- Git-installed plugins get no build step, so the server ships **pre-built** (one bundled file).

### Codex (from official docs, read through a summarising fetch)
- MCP: `~/.codex/config.toml`, `[mcp_servers.shipshow]` with `command` and `args`, or `codex mcp add shipshow -- <command>`.
- Instructions: skills in `~/.agents/skills/<name>/SKILL.md` (user) or `.agents/skills/` (repo). The user calls one with **`$shipshow`**, because Codex has no custom slash commands. Custom prompts are deprecated.
- Image viewing: the built-in `view_image` tool is on by default.

### Cursor (from official docs, read through a summarising fetch)
- MCP: `.cursor/mcp.json` or `~/.cursor/mcp.json`, `{"mcpServers": {"shipshow": {"type": "stdio", "command": ..., "args": [...]}}}`.
- Skills: `~/.cursor/skills/` or `~/.agents/skills/` (user), `.cursor/skills/` or `.agents/skills/` (project). The user types **`/shipshow`**. Rules (`.cursor/rules/*.mdc`) are context, not commands.
- Image viewing from a file path is **not confirmed**.

### Consequence for the design
Agents can't all be trusted to open images from a path, so the MCP server gets one more tool, `view_images`. It returns chosen candidate images (downscaled) as MCP image content, which every agent shows to its model.

## 4. Packaging (R4)

**Decision: committed bundle.**
- The MCP server, scanner and renderer are bundled with esbuild into one file in `agent-plugins/claude-code/server/`, plus the built scene page and assets.
- No `npm install` is needed on the user's machine.
- Chrome and FFmpeg are fetched on first run (section 2).

npm + `npx` stays possible later for Codex and Cursor users.

## 5. Music and fonts (R6)

- **Music:** ShipShow **generates its music in code** (simple synthesised tracks, one per mood). No third-party recordings means no licence risk on social media.
- **Fonts:** Inter (headings and body) and JetBrains Mono (code), both SIL Open Font License 1.1, which allows embedding in videos.
- **Icons:** Lucide (ISC licence).

## 6. Still open

- R7: current platform video limits. Look them up before release; the output sizes follow common 2026 specs.
- macOS and Linux render tests.
