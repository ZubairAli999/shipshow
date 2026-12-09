# ShipShow

Turn any project into 3D social media content, right from your AI coding agent.

Give ShipShow a project folder or an image. Your agent (Claude Code, Codex or Cursor) works out what the project is and creates:

- **1 post video**: square or 4:5, for LinkedIn, Facebook and WhatsApp
- **1–2 reels**: vertical 9:16, for Reels, Shorts and WhatsApp Status
- **1 image**: a still 3D render
- **Captions** for each platform

Everything renders on your own computer. You post the files yourself.

```
/shipshow:shipshow ./my-project
```

## Install

Requirements: Node.js 20+. Chrome or Edge is used if installed. On the first render ShipShow asks before downloading anything it still needs (FFmpeg about 30 MB; Chrome headless shell about 100 MB only if there is no Chrome or Edge). Downloads go to `~/.shipshow`. That is the only time ShipShow uses the network.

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

## Documents

| Document | Contents |
|---|---|
| [docs/USER-GUIDE.md](docs/USER-GUIDE.md) | **how to use ShipShow**: install, first video, changes, tips, problems |
| [docs/SPEC.md](docs/SPEC.md) | product overview: start here |
| [docs/PROJECT-TYPES.md](docs/PROJECT-TYPES.md) | 82 project types and how they're detected |
| [docs/SCENES.md](docs/SCENES.md) | the 16 3D scenes |
| [docs/OUTPUTS.md](docs/OUTPUTS.md) | formats, timelines, captions |
| [docs/STORYBOARD.md](docs/STORYBOARD.md) | the agent → renderer contract |
| [docs/AGENT-WORKFLOW.md](docs/AGENT-WORKFLOW.md) | what the agent does, privacy rules |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | components and tech |
| [docs/IMPLEMENTATION-PLAN.md](docs/IMPLEMENTATION-PLAN.md) | build phases |
| [docs/DECISIONS.md](docs/DECISIONS.md) | decisions and open questions |
| [docs/PHASE0-NOTES.md](docs/PHASE0-NOTES.md) | research: renderer choice, agent formats, licences |

## License

MIT. See [LICENSE](LICENSE). Bundled fonts, icons and npm packages keep their own open licences: see [assets/](assets/) and `agent-plugins/claude-code/server/licenses/`.
