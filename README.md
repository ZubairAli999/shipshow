<p align="center">
  <img src="agent-plugins/claude-code/.claude-plugin/icon.png" alt="ShipShow logo" width="140">
</p>

<h1 align="center">ShipShow</h1>

<p align="center">Turn any project into 3D social media content, right from your AI coding agent.</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT licence"></a>
  <img src="https://img.shields.io/badge/Claude%20Code-plugin-7c3aed.svg" alt="Claude Code plugin">
  <img src="https://img.shields.io/badge/renders-100%25%20local-22c55e.svg" alt="Renders 100% local">
  <a href="https://github.com/ZubairAli999/shipshow/actions/workflows/ci.yml"><img src="https://github.com/ZubairAli999/shipshow/actions/workflows/ci.yml/badge.svg" alt="CI: tests and a real render on Windows, macOS and Linux"></a>
</p>

Give ShipShow a project folder or an image. Your agent (Claude Code, Codex or Cursor) works out what the project is and creates:

- **1 post video**: square or 4:5, for LinkedIn, Facebook and WhatsApp
- **1–2 reels**: vertical 9:16, for Reels, Shorts and WhatsApp Status
- **1 image**: a still 3D render
- **Captions** for each platform

Everything renders on your own computer. You post the files yourself.

```
/shipshow:shipshow ./my-project
```

<p align="center">
  <img src="assets/demo/shipshow-post.gif" alt="ShipShow's post video about itself: a 3D plugin window with five feature cards, ending on a Star on GitHub button" width="400">
</p>

<p align="center"><em>The post video ShipShow rendered about itself, using only facts from this README.</em></p>

## Install

Requirements: Node.js 20+. Works on Windows, macOS and Linux (CI renders a real image and video on all three). Chrome or Edge is used if installed. On the first render ShipShow asks before downloading anything it still needs (FFmpeg about 30 MB; Chrome headless shell about 100 MB only if there is no Chrome or Edge). The optional voiceover downloads a speech model (about 118 MB) the first time you ask for it. Downloads go to `~/.shipshow`. These downloads are the only time ShipShow uses the network.

**Claude Code**

```
/plugin marketplace add ZubairAli999/shipshow
/plugin install shipshow@shipshow
```

Then `/shipshow:shipshow` (current folder), `/shipshow:shipshow ./my-app`, `/shipshow:shipshow ./screenshot.png`, or just ask "make a launch video for this project".

**Codex**: see [agent-plugins/codex/README.md](agent-plugins/codex/README.md). **Cursor**: see [agent-plugins/cursor/README.md](agent-plugins/cursor/README.md).

## What you get

```
my-project/shipshow-output/my-project-2026-12-08/
  post-4x5.mp4             12 s, loops
  reel-1-walkthrough.mp4   20–30 s, 9:16
  reel-2-teaser.mp4        12 s, 9:16
  image-4x5.png
  captions.md              LinkedIn, Facebook, Instagram, WhatsApp, YouTube Shorts
  storyboard.json          what was rendered; ask for changes and it renders a -v2
```

ShipShow only uses facts from your project (every fact has a source), never draws fake app screens, never opens secret files (`.env`, keys, credentials…), uploads nothing and posts nothing.

## Development

```bash
npm install
npm run typecheck
npm test                 # on Windows run from PowerShell or cmd (Git Bash's path casing confuses Vitest)
npm run build            # renderer page + plugin bundle in agent-plugins/claude-code/server
npm run render -- storyboard.json --out ./out [--only post,image]
claude --plugin-dir ./agent-plugins/claude-code
```

`npm run build` must be run and its output committed after changing code, because plugins are installed without a build step.

Set `SHIPSHOW_CHROME` or `SHIPSHOW_FFMPEG` to use a specific Chrome or FFmpeg. Set `SHIPSHOW_PROFILE=1` to print render timings.

| Package | What it does |
|---|---|
| `packages/shared` | storyboard schema, labels, scenes, timelines, theme, validation |
| `packages/scanner` | `scan_project` and the privacy deny list |
| `packages/renderer` | 3D scenes (Three.js) and the Chrome + FFmpeg render engine |
| `packages/mcp-server` | the MCP tools |

## License

MIT. See [LICENSE](LICENSE). Bundled fonts, icons and npm packages keep their own open licences: see [assets/](assets/) and `agent-plugins/claude-code/server/licenses/`.
