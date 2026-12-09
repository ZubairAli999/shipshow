# Implementation plan

Status (2026-12-08): all phases are built. Still open: tests on macOS/Linux, a 10-project test round, Codex/Cursor tests, platform limits (DECISIONS.md R7).

Each phase ends with something that works. Don't start a phase before the previous one is done.

## Phase 0: Verify facts (no product code)

- [x] Claude Code plugin format: `plugin.json`, skills, bundled MCP server (`.mcp.json`), how plugins are installed and tested locally
- [x] Codex: how to add an MCP server and instructions/skills (current format)
- [x] Cursor: how to add an MCP server and rules (current format)
- [x] Remotion: licence checked (not chosen; own Three.js renderer instead, see DECISIONS.md D12). WebGL headless on Windows works
- [ ] WebGL headless on macOS and Linux
- [x] Measure: render time of a 20 s 1080×1920 3D test video on a normal laptop
- [x] Decide packaging: committed bundle vs npm + `npx`
- [x] Find music and fonts with licences that allow social media use

Write the findings to `docs/PHASE0-NOTES.md`.

**Done when:** a hard-coded 3D test video renders on this machine, and every item above has a written answer.

## Phase 1: One scene, end to end

- [x] Monorepo setup: `packages/shared`, `packages/renderer`, TypeScript strict, tests
- [x] Storyboard schema v1 in `packages/shared` (zod) + validation tests
- [x] Shared building blocks: background, title, feature card, tech badge, CTA end card
- [x] Scene **S1 laptop/browser** with its fallback
- [x] Reel 1 (walkthrough) from a hand-written `storyboard.json`
- [x] CLI for development: `shipshow-render storyboard.json --out ./out`

**Done when:** a hand-written storyboard for a real web app gives a reel you'd actually post.

## Phase 2: All outputs

- [x] Post video (4:5 and 1:1) with a clean loop
- [x] Reel 2 (teaser)
- [x] Image (hero still)
- [x] Safe zones applied to reels
- [x] Music: by mood, mute option (generated in code instead of bundled tracks)
- [x] Output folder layout and `-v2` versioning

**Done when:** one storyboard produces the full set of files from [OUTPUTS.md](OUTPUTS.md).

## Phase 3: The agent fills the storyboard

- [x] `packages/scanner`: `scan_project` with the deny list + tests (fake project folders, including secret files that must never be read)
- [x] `packages/mcp-server`: `scan_project`, `view_images`, `list_scenes`, `validate_storyboard`, `render`, `save_captions`, `setup`
- [x] Skill text from [AGENT-WORKFLOW.md](AGENT-WORKFLOW.md): steps, questions, plan summary, captions, edit loop
- [ ] Test on 10 real projects of different types; check labels, facts and sources

**Done when:** `/shipshow <path>` on a real web app produces correct, honest outputs without manual editing.

## Phase 4: Claude Code plugin

- [x] `agent-plugins/claude-code`: `plugin.json`, skill, `.mcp.json`
- [x] Pre-built server and renderer bundle (packaging decided in Phase 0)
- [x] Validate the plugin and test it in a real Claude Code session
- [x] README: install, first run, example outputs

**Done when:** someone else can install the plugin from git and make a reel.

## Phase 5: More scenes

- [x] S16 logo reveal (the universal fallback)
- [x] S2 phones, S5 terminal, S6 code windows, S7 flow
- [x] Image-only input flow (group 12 types)

**Done when:** the 10 test projects from Phase 3 each get a fitting scene.

## Phase 6: Codex and Cursor

- [x] `agent-plugins/codex` (config snippet + skill copy)
- [x] `agent-plugins/cursor` (config snippet + skill copy)
- [ ] Test the same 3 projects in Codex and Cursor; outputs should match (not installed on the development machine)

## Phase 7: Remaining scenes

- [x] S10, S11, S12, S13
- [x] S3, S4, S8, S9, S14, S15

## Later (not planned yet)

- [x] Auto screenshots from the running web app (`capture_screenshots`, DECISIONS.md D19)
- Caption languages beyond English
- Auto-posting (needs platform API access and user login)
- User-made custom scenes and templates
- Short GIF output for READMEs
