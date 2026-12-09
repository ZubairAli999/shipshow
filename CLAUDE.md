# ShipShow: notes for Claude Code

ShipShow is a plugin for AI coding agents (Claude Code first, then Codex and Cursor). It turns a project folder or an image into 3D social media content: 1 post video (1:1 or 4:5), 1–2 reels (9:16), 1 image and captions. Everything renders locally. The user posts manually.

Status: built (v0.1). Open items are listed at the top of `docs/IMPLEMENTATION-PLAN.md`. After changing code run `npm run typecheck`, `npm test` and `npm run build`, and commit the build output in `agent-plugins/claude-code/server/` (plugins install without a build step).

## Documents

- `docs/SPEC.md`: product overview, scope, principles (start here)
- `docs/PROJECT-TYPES.md`: 82 types, purposes, industries, audiences, detection rules
- `docs/SCENES.md`: 16 3D scenes, fallbacks, style system
- `docs/OUTPUTS.md`: formats, timelines, safe zones, captions, output folder
- `docs/STORYBOARD.md`: the agent → renderer contract
- `docs/AGENT-WORKFLOW.md`: agent steps, privacy rules, edit loop
- `docs/ARCHITECTURE.md`: components, repo layout, MCP tools, tech choices
- `docs/IMPLEMENTATION-PLAN.md`: phases and progress
- `docs/DECISIONS.md`: decided items and open questions
- `docs/PHASE0-NOTES.md`: renderer choice, agent formats, licences

## Layout

- `packages/shared`: storyboard schema (zod), types, theme palettes
- `packages/scanner`: `scan_project`, safe signals and the deny list
- `packages/renderer`: Three.js scenes (`src/web`) and the headless Chrome + FFmpeg engine (`src/node`)
- `packages/mcp-server`: MCP tools `scan_project`, `view_images`, `capture_screenshots`, `list_scenes`, `validate_storyboard`, `render`, `save_captions`, `setup`
- `agent-plugins/claude-code`, `agent-plugins/codex`, `agent-plugins/cursor`: thin adapters
- `assets/`: fonts, icons, music (generated in code), each with a `LICENSES.md`
- `scripts/`: `build-web.mjs`, `build-plugin.mjs`, `dev-render.mjs`

## Rules that must not be broken

1. **Never invent.** Features, numbers, users and claims come only from the project or image. Every fact in `storyboard.json` has a `sources` entry.
2. **Never fake UI.** If there is no screenshot, scenes use their fallback. Never draw an invented app screen.
3. **Privacy.** The scanner never reads secret files (`.env*`, keys, credentials, `.ssh/`, etc.; full list in `docs/AGENT-WORKFLOW.md` §2). The deny list is enforced in `packages/scanner` and covered by tests.
4. **Local only.** No uploads and no telemetry. The only network use is the one-time renderer setup download, announced to the user.
5. **No posting** to social accounts in v1.
6. **Don't change the user's project**, except writing `shipshow-output/` and, with consent, one `.gitignore` line.
7. **The renderer never decides content.** It renders a validated `storyboard.json` and nothing else.
8. **Licences.** Every bundled asset (music, fonts, icons) has an open licence that allows social media use, recorded in `assets/*/LICENSES.md`. Device models are built in code.

## Conventions

- TypeScript strict with `noUncheckedIndexedAccess`.
- Every scene supports 3 framings (post, reel, image) and has a defined fallback.
- Text contrast ≥ 4.5:1. No flashing animations.
- Test agent plugins with a cheap model (for Claude Code: `--model haiku`).
