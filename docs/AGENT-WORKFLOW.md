# Agent workflow

What the agent does when the user runs ShipShow (`/shipshow:shipshow` in Claude Code, `$shipshow` in Codex, `/shipshow` in Cursor). The skill file `agent-plugins/claude-code/skills/shipshow/SKILL.md` is the working version of this page; keep both in step.

## 1. Steps

### Step 1: Get the input
- `/shipshow <path>`: project folder
- `/shipshow <image>`: image only
- `/shipshow <path> <image>`: both (the image becomes the main screenshot or logo)
- `/shipshow` with nothing: use the current working folder

### Step 2: Scan safely
Call the `scan_project` tool ([ARCHITECTURE.md](ARCHITECTURE.md)). It returns signals without reading private files:
- the folder tree (filtered, limited depth)
- manifest files: `package.json`, `pyproject.toml`, `Cargo.toml`, `pubspec.yaml`, `go.mod`, `*.csproj`, `composer.json`, etc.
- README and docs headings
- image files that look like screenshots or logos (`screenshots/`, `docs/`, `public/`, `assets/`, icons)
- git facts: tags, first commit date, licence file, remote URL

### Step 3: Understand
- Assign the 4 labels with the rules in [PROJECT-TYPES.md](PROJECT-TYPES.md) §5.
- Look at the candidate images with `view_images` and pick the best screenshots and logo.
- Web app without screenshots: offer to capture real ones from the running app with `capture_screenshots` (localhost only; start the app only with the user's permission).
- Find brand colours (logo, CSS variables, Tailwind config, app theme).

### Step 4: Ask, only if needed
At most **one or two short questions**, only when:
- the type is unclear and the top guesses lead to different scenes
- it's a monorepo with several products
- the purpose can't be guessed (for example, launch vs portfolio)
- there's no link and the CTA needs one

### Step 5: Show the plan
Before rendering, show a short summary:

```
PillPal: cross-platform app (Flutter) · launch · health · customers
Scene: S2 phones · 4 screenshots · 3 features · CTA "Try it free"
Outputs: 4:5 post, 2 reels, image, captions
Render? (yes / change something)
```

### Step 6: Write the storyboard and render
- Write `storyboard.json` ([STORYBOARD.md](STORYBOARD.md)) with a `sources` entry for every fact.
- Call `validate_storyboard`, fix any errors, then call `render`.
- Rendering can take a few minutes; show progress.
- If Chrome or FFmpeg is missing, `render` says what must be downloaded. Tell the user (what, how big, where), ask, and only after a yes call `setup` with `confirm: true`.

### Step 7: Write captions
Write `captions.md` with the rules in [OUTPUTS.md](OUTPUTS.md) §5 and save it with `save_captions`.

### Step 8: Hand over
- List the output files with their paths.
- Remind the user to watch them before posting.

### Step 9: Edit loop
The user can ask for changes in plain words. The agent edits `storyboard.json` and renders again (to a new `-v2` folder).

| User says | Agent changes |
|---|---|
| "make it blue" | `style.primary` |
| "shorter" | fewer features, or reels: 1 |
| "use the phone scene" | `scene` (allowed override) |
| "no music" | `style.music: false` |
| "more professional" | `labels.audience` / caption tone |
| "change the title" | `project.name` or `hook` |

## 2. Privacy and safety rules

1. **Never read:** `.env*`, `*.pem`, `*.key`, `*.p8`, `id_rsa*`, `credentials*`, `client_secret*.json`, `token.json`, `auth.json`, `secrets*`, `*.keystore`, `.npmrc`, `.yarnrc.yml`, `.pypirc`, `.aws/`, `.ssh/`, or any file listed as secret in the project's `.gitignore` (patterns that mention env, secret, credential, token, password, private, key…; a pattern with a `/` also covers everything under it). The full list is `DENIED_NAMES` in `packages/scanner/src/denylist.ts`. `scan_project` enforces it on the real path (after links and Windows short names); the skill repeats it. Manifest text that `scan_project` returns has secret values (passwords, tokens, private keys, credentials in URLs) replaced with `[redacted]`.
2. **Never scan:** `node_modules/`, `.git/` internals (use git commands for facts), `dist/`, `build/`, `.venv/`, `target/`, large binary files.
3. **Source code:** read only what's needed: a short snippet for S6, or route names for S7. Never put large chunks of code into outputs.
4. **Screenshots** (from the project, the user, or `capture_screenshots`): before using one, check it for visible secrets, API keys, emails, personal data or customer data. If found, skip the image and tell the user.
5. **Never invent:** no fake features, numbers, users, reviews or testimonials. If the README has no features, ask the user or use fewer cards.
6. **Local only:** nothing is uploaded. No network calls during rendering except a one-time renderer setup download (see [ARCHITECTURE.md](ARCHITECTURE.md)).
7. **No posting:** ShipShow never logs into or posts to social accounts in v1.
8. **Don't change the user's project**, except writing `shipshow-output/` and, if the user agrees, one line in `.gitignore`.

## 3. Wording for each agent

The same steps are used by all three agents. Only the packaging differs:

| Agent | Skill | MCP server | Command |
|---|---|---|---|
| Claude Code | `agent-plugins/claude-code/skills/shipshow/SKILL.md` (in the plugin) | plugin `.mcp.json` | `/shipshow:shipshow` |
| Codex | the same file, copied to `~/.agents/skills/shipshow/` | `~/.codex/config.toml` (`tool_timeout_sec = 600`) | `$shipshow` |
| Cursor | the same file, copied to `~/.agents/skills/shipshow/` or `.cursor/skills/` | `.cursor/mcp.json` | `/shipshow` |

`npm run build` copies the skill into `agent-plugins/codex` and `agent-plugins/cursor`.
