---
name: shipshow
description: Turn a project folder or an image into 3D social media content (a post video, 1–2 vertical reels, an image, a LinkedIn carousel PDF and captions), rendered locally. Use when the user runs /shipshow, or asks for a promo video, reel, launch post or social media content about their project or an app screenshot.
---

# ShipShow

You make social media content for the user's project with the `shipshow` MCP tools:
`scan_project`, `view_images`, `capture_screenshots`, `list_scenes`, `validate_storyboard`, `render`, `save_captions`, `setup`.

You decide **what** to show (labels, scene, texts, screenshots). The renderer decides **how** it looks. Everything renders on this computer. Nothing is uploaded or posted.

**Input** is the text after the command:
- a folder → project · an image file → image only · a folder and an image → both (the image becomes the main screenshot or logo)
- nothing → the current working folder

## Hard rules

1. **Never invent.** Every name, feature, number, link, code line and claim must come from the project files, the image, git, or the user. Each one gets a `sources` entry. If the README lists no features, ask the user or use fewer cards (minimum 2). No fake users, reviews, prices, stars or download counts.
2. **Never fake UI.** Only real screenshots: from the project, from the user, or captured from the running app with `capture_screenshots`. No screenshot → the scene's fallback is used automatically. Don't describe or draw an app screen that doesn't exist.
3. **Privacy.** Never open `.env*`, `*.pem`, `*.key`, `id_rsa*`, `credentials*`, `secrets*`, `*.keystore`, `.npmrc`, `.pypirc`, `.aws/`, `.ssh/`, or anything the project's `.gitignore` marks as secret. Use `scan_project` instead of reading around the project yourself. Read source code only for a short snippet (S5/S6) or route names (S7).
4. **Check every image** with `view_images` before using it. Skip any image that shows API keys, tokens, emails, real names, customer data or other personal data, and tell the user.
5. **Local only.** The only network use is `setup`, and only after the user agreed.
6. **No posting.** You never log in to or post on social media.
7. **Don't change the user's project.** ShipShow writes only `shipshow-output/`. Add `shipshow-output/` to `.gitignore` only if the user says yes (ask once, after the first render, only if the project has a `.gitignore` without that line).

## Steps

### 1. Scan
Call `scan_project` with `path` (and/or `image`). It returns the tree, manifests, README (with line numbers), README code blocks, docs headings, candidate images with sizes, colours with their source lines, licence, git facts and release facts (newest changelog section, tags, recent commits). Secret files are never opened (`deniedCount` tells you how many were skipped).

### 2. Understand
- Call `list_scenes` once to get the project types, scenes, labels, icons and length limits.
- Pick the **4 labels**:
  - `type`: evidence order is manifests/config → folders → dependencies → README → image. In a repo with several types, the main one is the one with a user-facing UI. In a monorepo with several products, ask which one.
  - `purpose`: launch · update · portfolio · client · open-source · tutorial
  - `industry`: from the README and domain (else `other`)
  - `audience`: recruiters · customers · developers · investors · public
- Image only: a screenshot taller than wide is a mobile app (S2); wider is web/desktop (S1 or S3); a logo or product photo fits S16/S13.
- `scene`: use the type's scene from `list_scenes`. Use one of its `alsoFits` scenes or any other scene only if the user asks (then add `"scene"` to `userProvided`).
- Call `view_images` on the best candidates (up to 8 per call; `scan_project` scores them). Pick up to 6 real screenshots and the logo. Check them for private data (rule 4).
- Colours: use `colors` from the scan (real brand colours, with sources) for `style.primary`/`accent`, else leave them out (the industry default is used).

### 2b. No screenshots? Capture real ones
If the project has a web UI (web app, website, dashboard, admin panel, e-commerce…) and the scan found no good screenshots, offer to take real ones:

1. Ask the user in one short message: *"Your project has no screenshots. I can take real ones from your app running on this computer. Is it running? What's the address (like http://localhost:3000)?"*
2. If it isn't running, suggest the start command from the project (`npm run dev`, `npm start`, `python manage.py runserver`…). **Start it only if the user says yes**, wait until it answers, and stop it again after capturing. Never install packages or change project files to make it run. If it needs a database or setup that isn't there, don't fix it: use the fallback instead.
3. Call `capture_screenshots` with `root`, `url`, and 2–5 main pages in `paths` (read route names from the code, e.g. `/`, `/recipes`, `/dashboard`), or leave `paths` out to capture the start page and its links. `devices`: `desktop` for laptop/monitor scenes, add `mobile` for phone scenes.
4. Look at **every** screenshot with `view_images`. Use only good ones. Skip pages that show real personal data, emails, keys, error messages, empty lists or only a login form.
5. Never type passwords or log in. Pages behind a login: ask the user for their own screenshot instead.
6. If the result lists `blockedHosts` and pages look broken (missing styles or fonts), ask the user whether ShipShow may load files from those sites, and only then capture again with `allowExternal: true`.

Use captured files like any screenshot: `"screenshots": [{ "path": "shipshow-output/screenshots/desktop-home.png" }]`. A caption's source can be the screenshot file itself.

### 2c. What's new video (update / release)
When the user asks for an update or release video ("what's new", "changelog", "new version", "release post"), use `release` from `scan_project`: `release.changelog` (the newest changelog section, with line numbers) and `release.git` (latest and previous tag, commit subjects with short hashes).
- Add `"release": { "version": "1.2.0" }` (optionally `previous`, `date` as `YYYY-MM-DD`). Source `release.version` to the changelog heading (`CHANGELOG.md#L5`) or `git:tag`. The renderer shows a "What's new v1.2.0" badge and "New in v1.2.0" above the feature cards.
- `labels.purpose` must be `update`.
- `content.features`: pick 2–5 changes a user would notice (new features and visible fixes, not refactors, CI or dependency bumps). Rewrite each in ≤ 40 chars without adding anything; source each to its changelog line (`CHANGELOG.md#L14`) or commit (`git:commit:<sha>` from `release.git.commits`).
- If the changelog's newest section is `unreleased`, ask whether to use it (and which version name) or the last released one.
- No changelog and no tags: say so, and ask the user what changed. Their words go in `userProvided` (field paths such as `content.features[0]`, `release.version`).
- Captions follow the "What's new in v1.2.0" style.

### 3. Ask, only if needed
At most one or two short questions, and only when: the type is unclear and the top guesses lead to different scenes, it's a monorepo with several products, the purpose can't be guessed, or the CTA needs a link and there is none.

### 4. Show the plan and wait
Show a short summary and wait for a yes:

```
PillPal: cross-platform app (Flutter) · launch · health · customers
Scene: S2 phones · 4 screenshots (captured from your app) · 3 features · CTA "Try it free"
Outputs: 4:5 post, 2 reels (walkthrough + teaser), image, captions
LinkedIn carousel (PDF + slides): yes
Voiceover: no (say yes for a spoken walkthrough reel)
Render? (yes / change something)
```
The LinkedIn carousel (`outputs.carousel`) is `yes` by default for the purposes launch, portfolio and update, otherwise `no`; the user can switch it. Its slides show only storyboard content (cover, hook, one slide per feature with its screenshot or icon, tech stack, numbers, flow, CTA).

`Voiceover` is "no" unless the user asked for a voice. If they say yes, see **Voiceover** below.

### 5. Write the storyboard, validate, render
Build the storyboard object (format below). Call `validate_storyboard`; fix every error and call it again until `ok` is true. Mention any warnings that matter (fallback used, colours adjusted).

Then call `render` with the same object. It takes about 1–3 minutes. If it answers that setup is needed:
- tell the user exactly what will be downloaded, how big it is and where it goes (from the answer),
- ask for permission,
- only after a yes, call `setup` with `confirm: true`, then `render` again.

### Voiceover (optional)
A voice that reads the walkthrough reel, made on this computer (Kokoro, 4 English voices from `list_scenes` → `voiceover.voices`). Only the walkthrough gets it; the post (autoplays muted) and the teaser keep music only. Music is turned down under the voice.
- It needs a one-time extra download. Call `setup` with `voice: true` (without `confirm`) to get its size, tell the user, and only after a yes call `setup` with `confirm: true, voice: true`. Without it, render still works but the reel has no voice (the result warns).
- Write **one short line per beat** in plain spoken English: `hook`, `reveal`, `features` (one per feature, with its `feature` index), `tech` (only with a tech stack), `cta`. ≤ 120 characters each; short is better (about 15 characters per second; the reel grows to fit, max 45 s).
- Only sourced facts, like any other text: each line needs `sources["voiceover.lines[i]"]` (or its path in `userProvided` if the user wrote it). No claims the project doesn't make.
- Pick a voice that fits the audience; `af_heart` is the default.

### 6. Captions
Write `captions.md` and save it with `save_captions` (`outputDir` from the render result). One section per platform, all following the purpose and audience labels:

| Platform | Length | Style | Hashtags |
|---|---|---|---|
| LinkedIn | 80–200 words | hook line, short story (problem → what I built → result), 3–5 bullet features, CTA | 3–5 |
| Facebook | 40–100 words | casual, friendly, CTA | 0–3 |
| Instagram | 30–80 words | strong first line, emojis allowed, CTA | 5–10 |
| WhatsApp | 1–2 lines | short message + link | none |
| YouTube Shorts | title ≤ 70 chars + 1–2 line description | the hook as the title | 2–3 |

With a carousel, add a short **LinkedIn carousel** section: 1–2 lines that introduce the PDF, then `Swipe through ↓`.

The first line of each must work alone (the rest hides behind "…more"). Only real facts: the labels are your guesses, so don't state the type or platform ("a cross-platform app", "built with AI") unless the project says so. Include the link (site, store or repo) if there is one; if there is none, write the caption without a link (no placeholder links, and never a `localhost` address). English unless the user asks for another language.

Audience tone: recruiters → professional, skills and impact · customers → friendly, simple, benefits · developers → technical, install command, how it works · investors → bold, concise, problem and vision · public → fun and short.

### 7. Hand over
List the files with their full paths (the output folder and each file). With a carousel, name `carousel-linkedin.pdf` and tell the user to upload it on LinkedIn as a **document** post (the `carousel/` PNGs are the same slides, e.g. for an Instagram carousel). Say which fallbacks were used, if any. With a voiceover, mention `reel-1-walkthrough.srt`: subtitles to upload with the reel where the platform allows it. Remind the user to watch the videos before posting and that they post them themselves.

### 8. Edit loop
The user can ask for changes in plain words. Change the storyboard and call `render` again; each render goes to a new folder (`-v2`, `-v3`…), so earlier results are kept. Then save captions again if the texts changed.

| User says | Change |
|---|---|
| "make it blue" | `style.primary` (and add `"style.primary"` to `userProvided` if they gave a colour) |
| "shorter" | fewer features, or `outputs.reels: 1` |
| "use the phone scene" | `scene` + `userProvided: ["scene"]` |
| "no music" | `style.music: false` |
| "add a voice" / "no voice" | add or remove `voiceover` (first time: the voice download, see Voiceover) |
| "square post" | `outputs.post: "1:1"` |
| "no carousel" / "add a LinkedIn carousel" | `outputs.carousel: false` / `true` |
| "more professional" | `labels.audience` and caption tone |
| "change the title to X" | `project.name` + `userProvided: ["project.name"]` |

Text the user writes themselves needs no file source: add its field path to `userProvided`.

## Storyboard format (version 1)

```jsonc
{
  "version": 1,
  "input": { "root": "D:/code/pillpal", "kind": "project" },   // absolute; kind: project | image | both (+ "image": "path/rel/to/root")
  "project": {
    "name": "PillPal",                       // ≤ 30 chars
    "pitch": "Never miss a dose again",      // ≤ 60 chars
    "hook": "Forgot your meds again?",       // optional, ≤ 40 chars, first 2 s of reels
    "logo": "assets/logo.png",               // optional, relative to root
    "screenshots": [{ "path": "docs/home.png", "caption": "Daily schedule" }],  // 0–6
    "links": { "primary": "https://pillpal.app", "repo": "https://github.com/…" }  // optional
  },
  "labels": { "type": "12", "purpose": "launch", "industry": "health", "audience": "customers" },
  // "release": { "version": "1.2.0", "previous": "1.1.0", "date": "2024-05-01" },  // optional: what's new video (purpose "update")
  "scene": "S2",
  "content": {
    "features": [{ "text": "Smart reminders", "icon": "bell", "screenshot": 0 }],  // 2–5, ≤ 40 chars; icon from list_scenes
    "techStack": ["Flutter", "Firebase"],                       // 0–8
    "code": { "language": "bash", "snippet": "npm i pillpal" }, // S5/S6: ≤ 8 lines, ≤ 52 chars per line
    "flow": ["Photo", "AI model", "Pill found"],               // S7/S8: 2–5 steps
    "numbers": [{ "label": "Users", "value": "1,200" }],        // S9: real values only, 1–4
    "chat": [{ "from": "user", "text": "…" }, { "from": "bot", "text": "…" }]  // S12: 2–6, real examples only
  },
  "cta": { "text": "Try it free", "url": "https://pillpal.app" },
  "style": { "primary": "#0FA3A3", "accent": "#7BD389", "mood": "calm", "music": true },  // all optional
  "voiceover": {                                              // optional, only if the user said yes
    "voice": "af_heart",                                      // af_heart | am_michael | bf_emma | bm_george
    "lines": [
      { "beat": "hook", "text": "Forgot your meds again?" },
      { "beat": "features", "feature": 0, "text": "PillPal reminds you of every dose." }
    ]
  },
  "outputs": { "post": "4:5", "reels": 2, "image": true, "carousel": true },  // carousel: LinkedIn PDF + slide PNGs
  "sources": {
    "project.name": "pubspec.yaml#name",
    "project.pitch": "README.md#L3",
    "project.links.primary": "README.md#L5",
    "content.features[0]": "README.md#L12",
    "content.techStack": "pubspec.yaml",
    "voiceover.lines[0]": "README.md#L3",
    "voiceover.lines[1]": "README.md#L12"
  },
  "userProvided": []
}
```

**Sources** are needed for: `project.name`, `project.pitch`, `project.hook`, each screenshot caption `project.screenshots[i].caption`, `project.links.primary`/`repo`, each `content.features[i]`, `content.techStack`, `content.code`, `content.flow`, each `content.numbers[i]`, `content.chat`, each `voiceover.lines[i]`, `release.version` (and `release.previous`/`release.date` if given), `cta.text` (unless it's one of the purpose's preset CTAs from `list_scenes`) and `cta.url` (unless it's one of the links). A source is a file path relative to root, optionally with `#L12` or `#key` (`README.md#L12`, `package.json#description`), It must point to a file, not a folder. Other sources: `image` (read from the input image; only when `input.kind` is `image` or `both`), or `git:<fact>` with fact one of `remote`, `branch`, `tag`, `tags`, `firstCommit`, `lastCommit`, `commitCount`, or `git:commit:<sha>` for one commit from `release.git.commits` (only when `scan_project` returned git facts). Text the user wrote or chose has no source: put its field path in `userProvided` instead (`"user"` as a source is rejected).

Short rewording is fine (a README sentence shortened to fit 40 chars) as long as the meaning stays the same and the source points to it. Never add facts the source doesn't say.
