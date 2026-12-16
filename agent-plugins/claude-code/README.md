# ShipShow for Claude Code

## Install

```
/plugin marketplace add ZubairAli999/shipshow
/plugin install shipshow@shipshow
```

For development: `claude --plugin-dir ./agent-plugins/claude-code`.

## Use

```
/shipshow:shipshow                 # the current folder
/shipshow:shipshow ./my-app        # a project folder
/shipshow:shipshow ./shot.png      # one image
/shipshow:shipshow ./my-app ./shot.png
```

Or just ask: "make a launch video for this project".

## What's inside

- `.claude-plugin/plugin.json`: the plugin manifest
- `.mcp.json`: starts the MCP server (`node server/index.mjs`)
- `skills/shipshow/SKILL.md`: the workflow the agent follows
- `server/`: the built MCP server, renderer page, fonts and licences (made by `npm run build` in the repo root; no install step needed)

## What it runs on your computer

- A local MCP server: `node server/index.mjs`. It starts when the plugin loads and talks only to Claude Code.
- Headless Chrome (or Edge) to draw the 3D frames, and FFmpeg to encode the MP4 files.
- It reads the project folder or image you give it. It never opens secret files (`.env*`, keys, credentials, `.ssh/` and similar).
- It writes only to `shipshow-output/` in your project and to its cache folder `~/.shipshow`. With your consent it adds one line to `.gitignore`.
- Screenshots are taken only from apps running on your own computer (`localhost`); other addresses are refused.

## Network and privacy

ShipShow uploads nothing, has no telemetry and never posts to social accounts. Your project files stay on your computer.

The only network use is downloading the tools below. Each download is announced first with its size and source, happens once, and is saved in `~/.shipshow`:

| Download | When | Size | From |
|---|---|---|---|
| FFmpeg | first render, if FFmpeg is not found | about 30 MB | `github.com/eugeneware/ffmpeg-static` releases |
| Chrome headless shell | first render, only if no Chrome or Edge is installed | about 100 MB | `storage.googleapis.com` (Google Chrome for Testing) |
| Voiceover model (Kokoro-82M) and speech runtime | only if you ask for a voiceover | about 118 MB | `huggingface.co` and `cdn.jsdelivr.net` |

The voiceover files are checked against fixed SHA-256 hashes after download. Speech is generated on your computer.

## Source code

The files in `server/` are built output, committed so the plugin installs without a build step:

- `server/index.mjs` is the MCP server, bundled from `packages/mcp-server`, `packages/scanner`, `packages/renderer` and `packages/shared`.
- `server/web/app.js` and `server/web/carousel.js` are the renderer pages, bundled from `packages/renderer/src/web` (they include Three.js).

The readable TypeScript source is in [`packages/`](https://github.com/ZubairAli999/shipshow/tree/main/packages). To rebuild the same files: `npm install && npm run build` in the repo root (see `scripts/build-web.mjs` and `scripts/build-plugin.mjs`). Licences of everything bundled are in `server/licenses/`.

## Licence

MIT. See [LICENSE](LICENSE).
