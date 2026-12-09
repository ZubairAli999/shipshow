# ShipShow user guide

ShipShow makes social media videos about your project. It works inside your AI coding agent (Claude Code, Codex or Cursor).

You give it a project folder or an image. It gives you:

| File | What it is | Where to post it |
|---|---|---|
| `post-4x5.mp4` | 12-second video that loops | LinkedIn, Facebook, WhatsApp chats |
| `reel-1-walkthrough.mp4` | 20–30 second vertical video | Instagram Reels, Facebook Reels, YouTube Shorts, WhatsApp Status |
| `reel-2-teaser.mp4` | 12-second vertical video | same as above |
| `image-4x5.png` | one still picture | any feed, or as a cover image |
| `captions.md` | ready-to-copy text for each platform | paste it with your video |

Everything is made on your own computer. ShipShow does not upload anything and does not post for you. You post the files yourself.

---

## 1. Before you start

You need:
- **Node.js 20 or newer.** Check with `node --version`.
- **Chrome or Edge** installed. This is optional: if you have neither, ShipShow can download a small Chrome (about 100 MB).
- **About 30 MB for FFmpeg**, the tool that makes the MP4 files. ShipShow downloads it the first time, only if you say yes.

---

## 2. Install

### Claude Code

Type these two lines in Claude Code:

```
/plugin marketplace add ZubairAli999/shipshow
/plugin install shipshow@shipshow
```

Or from a local copy: `/plugin marketplace add D:\path\to\shipshow`

Then restart Claude Code.

### Codex

See [agent-plugins/codex/README.md](../agent-plugins/codex/README.md). In short:
- add the server to `~/.codex/config.toml`
- copy the skill folder to `~/.agents/skills/`
- then type `$shipshow`

### Cursor

See [agent-plugins/cursor/README.md](../agent-plugins/cursor/README.md). In short:
- add the server to `.cursor/mcp.json`
- copy the skill folder to `~/.agents/skills/`
- then type `/shipshow`

---

## 3. Make your first video

Open your project in Claude Code and type:

```
/shipshow:shipshow
```

This uses the folder you are in. You can also give it a path:

| You type | ShipShow uses |
|---|---|
| `/shipshow:shipshow` | the current folder |
| `/shipshow:shipshow ./my-app` | the `my-app` folder |
| `/shipshow:shipshow ./screenshot.png` | only this image (no project) |
| `/shipshow:shipshow ./my-app ./screenshot.png` | the folder, with this image as the main screenshot |

You can also just ask in normal words: *"make a launch video for this project"*.

### What happens next

1. **It reads your project safely.** It looks at the README, `package.json` and similar files, and your images. It never opens secret files like `.env`, keys or passwords.
2. **It may ask 1 or 2 short questions,** only if it really needs to. For example: *"Is this a new launch or an update?"*
3. **It shows you a plan:**
   ```
   PillPal: mobile app · launch · health · customers
   Scene: phones · 4 screenshots · 3 features · button "Try it"
   Outputs: 4:5 post, 2 reels, image, captions
   Render? (yes / change something)
   ```
   Check it. Say **yes**, or say what to change.
4. **First time only:** it asks to download FFmpeg (and Chrome if needed). It tells you the size and where the files go (`~/.shipshow`). Say yes once, and it is never asked again.
5. **It makes the videos.** This takes about 1–3 minutes.
6. **It gives you the list of files.**

### Where are my files?

In your project, inside a new folder:

```
my-app/shipshow-output/my-app-2026-12-08/
```

If you gave only an image, they go to `ShipShow` in your home folder (for example `C:\Users\you\ShipShow\` or `~/ShipShow/`).

ShipShow may ask: *"Add shipshow-output/ to .gitignore?"* Say yes if you don't want the videos in git.

---

## 4. Change something

Just say what you want. ShipShow makes a new version in a new folder (`-v2`, `-v3`…), so your old files stay.

| You say | What changes |
|---|---|
| "make it blue" or "use #FF5500" | the main colour |
| "shorter" | fewer features, or only one reel |
| "no music" | videos without sound |
| "square post" | post becomes 1:1 instead of 4:5 |
| "use the laptop scene" | the 3D scene |
| "change the title to …" | the big title text |
| "more professional" | the tone of the captions |
| "add the link https://…" | the link on the end button and in the captions |
| "captions in Spanish" | caption language |

---

## 5. Get better results

ShipShow only uses what is really in your project. It never invents features, numbers or app screens. So the better your project files are, the better your videos will be.

**Add screenshots.** This is the biggest improvement.
- **Easiest for web apps:** start your app (for example `npm run dev`). ShipShow asks for its address (like `http://localhost:3000`) and takes real screenshots of your pages by itself. It only looks at pages: it does not click, type or log in. Pages behind a login are not captured. The screenshots are saved in `shipshow-output/screenshots/`.
- Or add your own:
  - Put real screenshots of your app in a folder like `screenshots/`, `docs/` or `assets/`.
  - Use names with "screenshot", "screen" or "demo" in them, for example `screenshot-home.png`.
- Wide screenshots appear on a laptop or monitor. Tall ones appear on phones.
- With no screenshots, ShipShow shows your features on cards instead. It never draws a fake screen.

**Write features in your README.** A short list works best:
```markdown
## Features
- Smart reminders
- Family sharing
- Works offline
```
Keep each item short (under 40 letters).

**Add a logo.** Put it in the project with "logo" in the file name, for example `assets/logo.png`.

**Add a link.** Put your website, app store or GitHub link in the README. The end button and the captions will use it.

**Brand colours** are found automatically in CSS variables (like `--primary: #0FA3A3`), Tailwind config or app theme files.

**Numbers** ("1,200 users") are shown only if they are written in your project. ShipShow never makes up numbers.

---

## 6. Before you post

- **Watch every video** from start to end.
- **Check screenshots for private data** (emails, names, API keys). ShipShow checks too, but you know your data best.
- **Read the captions.** Change the words to sound like you.
- Post the files yourself, with the caption for that platform from `captions.md`.

---

## 7. Privacy

- ShipShow **never opens** secret files: `.env` files, keys, certificates, `credentials`, `secrets`, `.ssh/`, `.aws/`, database dumps, and files your `.gitignore` marks as secret.
- **Nothing is uploaded.** The videos are made on your computer.
- The **only internet use** is the one-time download of FFmpeg (and Chrome if needed), and only after you say yes.
- ShipShow **never posts** to your social accounts.
- It **does not change your project.** It only writes the `shipshow-output/` folder, and one `.gitignore` line if you agree.

---

## 8. Problems and fixes

| Problem | Fix |
|---|---|
| "One-time setup needed" | Say yes to the download. Or install FFmpeg yourself and set `SHIPSHOW_FFMPEG` to its path. |
| No Chrome found and you don't want a download | Install Chrome or Edge, or set `SHIPSHOW_CHROME` to your Chrome path (a full path). |
| "The browser at … could not start" | Common with snap Chromium on Linux. Say yes when setup offers ShipShow's own Chrome, or set `SHIPSHOW_CHROME`. To try the old browser again, remove `failedSystemChrome` from `~/.shipshow/state.json`. |
| "… is a link" or "link to a folder outside" | Your project contains a link inside `shipshow-output`. ShipShow never writes through links; remove the link and try again. |
| A screenshot page is skipped as "redirected to /login" | The page needs a login, which ShipShow never does. Capture public pages, or add screenshots yourself. |
| Codex stops while rendering | Add `tool_timeout_sec = 600` to the `shipshow` server in `~/.codex/config.toml`. |
| "fallback is used" message | The scene needs something your project doesn't have (usually screenshots). Add screenshots, or accept the fallback. |
| A feature or number is missing from the video | ShipShow only uses facts it can find. Add it to the README, or tell the agent the exact text. Text you give is marked as written by you. |
| Wrong project type, scene or audience | Tell the agent, for example: "this is a game, for the public". |
| Rendering is slow | Close other heavy apps. A computer with a graphics card is faster. A normal laptop takes 1–3 minutes. |
| "not on this computer" when taking screenshots | ShipShow only captures apps running on your own computer (`localhost`). Start the app locally first. |
| Screenshots look unstyled | The page loads fonts or styles from the internet, which ShipShow blocks by default. Tell the agent it may load them. |
| Plugin tools don't show up | Restart Claude Code. Type `/plugin` to check that ShipShow is installed and enabled. |

---

## 9. Quick summary

1. Install the plugin (once).
2. Open your project and type `/shipshow:shipshow`.
3. Check the plan and say **yes**.
4. Say yes to the one-time download (first time only).
5. Wait 1–3 minutes.
6. Watch the videos in `shipshow-output/`.
7. Ask for changes if you want.
8. Post them yourself with the text from `captions.md`.
