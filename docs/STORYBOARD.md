# storyboard.json: the agent → renderer contract

The agent decides **what** to show. The renderer decides **how** it looks. `storyboard.json` is the only thing passed between them.

- The agent writes it after analysing the project.
- The renderer validates it, then renders the outputs.
- The user can edit it (or ask the agent to) and render again.

## 1. Schema (version 1)

```jsonc
{
  "version": 1,

  "input": {                                 // what the user gave
    "root": "D:/code/pillpal",               // absolute; every other path is relative to it
    "kind": "project",                       // project | image | both
    "image": "shot.png"                      // the input image (kind image or both)
  },

  "project": {
    "name": "PillPal",                       // required, ≤ 30 chars
    "pitch": "Never miss a dose again",      // required, ≤ 60 chars
    "hook": "Forgot your meds again?",       // optional, ≤ 40 chars, first 2 s of reels
    "logo": "assets/logo.png",               // optional, path relative to the project
    "screenshots": [                         // optional, 0–6 paths
      { "path": "docs/screens/home.png", "caption": "Daily schedule" }
    ],
    "links": { "primary": "https://…", "repo": "https://github.com/…" }  // optional
  },

  "labels": {
    "type": "12",                 // id from PROJECT-TYPES.md ("1"–"70" or "A"–"L")
    "purpose": "launch",          // launch | update | portfolio | client | open-source | tutorial
    "industry": "health",         // see PROJECT-TYPES.md §3
    "audience": "customers"       // recruiters | customers | developers | investors | public
  },

  "scene": "S2",                  // S1–S16; must match the type unless the user overrode it

  "content": {
    "features": [                 // 2–5 items, each ≤ 40 chars
      { "text": "Smart reminders", "icon": "bell", "screenshot": 0 }
    ],
    "techStack": ["Flutter", "Firebase"],          // 0–8 items
    "code": { "language": "bash", "snippet": "npm i pillpal" },  // S5/S6 only, ≤ 8 lines, ≤ 52 chars per line
    "flow": ["Photo", "AI model", "Pill detected"],             // S7 only, 2–5 steps
    "numbers": [{ "label": "Users", "value": "1,200" }],         // S9 only; real values only, 1–4
    "chat": [{ "from": "user", "text": "…" }, { "from": "bot", "text": "…" }]  // S12 only, 2–6, real examples only
  },

  "cta": { "text": "Try it free", "url": "https://…" },

  "style": {
    "primary": "#0FA3A3",         // optional; else industry default
    "accent": "#7BD389",
    "mood": "calm",               // energetic | calm | techy
    "music": true
  },

  "outputs": {
    "post": "4:5",                // "4:5" | "1:1"
    "reels": 2,                   // 1 | 2
    "image": true
  },

  "sources": {                    // where each fact came from (for "never invent")
    "project.pitch": "README.md#L3",
    "content.features[0]": "README.md#L12"
  },

  "userProvided": ["scene"]       // field paths the user wrote or chose themselves (no file source needed)
}
```

## 2. Validation rules (renderer checks before rendering)

1. `version` is supported.
2. All required fields are present; text fits the length limits.
3. Every file path exists, is inside the project (or is the input image), and is an image type (PNG, JPG, WebP, SVG).
4. `scene` exists. Scene-specific fields are present (for example `code` for S5 and S6), or the scene's fallback is used.
5. Colours are valid hex values; text contrast is ≥ 4.5:1 (otherwise auto-adjust and warn).
6. Every fact has an entry in `sources`, or its field path is in `userProvided`. Fields that need one: `project.name`, `project.pitch`, `project.hook`, `project.screenshots[i].caption`, `project.links.primary` / `repo`, `content.features[i]`, `content.techStack`, `content.code`, `content.flow`, `content.numbers[i]`, `content.chat`, `cta.text` (unless it is a preset CTA of a purpose), `cta.url` (unless it is one of the links).
7. A source is one of:
   - a file path relative to `input.root`, optionally with `#L12` or `#key`. It must be a file (not a folder, not the root itself), exist inside the root and not be private;
   - `image`: read from the input image (only with `kind` image or both);
   - `git:<fact>`, where fact is one of `remote`, `branch`, `tag`, `tags`, `firstCommit`, `lastCommit`, `commitCount` (from `scan_project`'s git facts; there are none when the folder is not the top of its own repository).

   Facts the user wrote are not given a source: their field path goes in `userProvided`. `"user"` as a source is rejected.
8. The scene fits the type (the type's scene or one in `alsoFits`), unless `"scene"` is in `userProvided`.
9. With `kind` image or both, `input.image` is required.
10. `input.root` is an absolute path to an existing folder (checked even when no file is referenced).

On failure the renderer returns a list of errors; it never renders a broken storyboard.

## 3. Example: CLI tool

```json
{
  "version": 1,
  "input": { "root": "/home/me/code/fastgrep", "kind": "project" },
  "project": { "name": "fastgrep", "pitch": "Search code 10× faster" },
  "labels": { "type": "39", "purpose": "open-source", "industry": "developer-tools", "audience": "developers" },
  "scene": "S5",
  "content": {
    "features": [{ "text": "Multi-threaded search" }, { "text": "Respects .gitignore" }],
    "techStack": ["Rust"],
    "code": { "language": "bash", "snippet": "cargo install fastgrep\nfastgrep \"TODO\" src/" }
  },
  "cta": { "text": "Star on GitHub", "url": "https://github.com/…" },
  "outputs": { "post": "1:1", "reels": 1, "image": true },
  "sources": {
    "project.name": "Cargo.toml#name", "project.pitch": "README.md#L1",
    "content.features[0]": "README.md#L8", "content.features[1]": "README.md#L9",
    "content.techStack": "Cargo.toml", "content.code": "README.md#L14", "cta.url": "git:remote"
  }
}
```

## 4. Versioning

Breaking changes increase `version`. The renderer supports the current version and the previous one.
