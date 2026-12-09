# Outputs

## 1. What ShipShow creates

| Output | Count | Format | Size | Length | Used on |
|---|---|---|---|---|---|
| Post video | 1 | MP4 (H.264, AAC) | 1080×1080 (1:1) or 1080×1350 (4:5) | 10–15 s, loops cleanly | LinkedIn and Facebook feeds, WhatsApp chats |
| Reel 1: walkthrough | 1 | MP4 (H.264, AAC) | 1080×1920 (9:16) | 20–30 s | Instagram / Facebook Reels, YouTube Shorts, WhatsApp Status |
| Reel 2: teaser (optional) | 0–1 | MP4 (H.264, AAC) | 1080×1920 (9:16) | 10–15 s | same as reel 1 |
| Image | 1 | PNG | 1080×1350 (4:5) | still | thumbnail, cover, image-only post |
| Captions | 1 file | Markdown | none | none | copy-paste per platform |

Frame rate: 30 fps. Default post ratio: 4:5 (takes more feed space). The user can ask for 1:1.

Platform limits change. Check the current limits for each platform before release ([DECISIONS.md](DECISIONS.md)).

## 2. Timelines

### Reel 1: walkthrough (about 24 s)

| Time | Beat | Content |
|---|---|---|
| 0–2 s | Hook | big title or question, fast motion: the viewer decides here whether to keep watching |
| 2–5 s | Reveal | the 3D scene enters (device, terminal, logo…) |
| 5–17 s | Features | 3–4 features, about 3 s each: screen changes + feature card |
| 17–20 s | Tech | tech stack badges |
| 20–24 s | CTA | call to action, link, logo |

### Reel 2: teaser (about 12 s)

| Time | Beat | Content |
|---|---|---|
| 0–2 s | Hook | problem or bold question |
| 2–9 s | Wow moment | the single most impressive feature |
| 9–12 s | CTA | call to action, logo |

### Post video (about 12 s)

| Time | Beat |
|---|---|
| 0–3 s | scene + title |
| 3–9 s | 2–3 features |
| 9–12 s | CTA, ends on a frame that loops back to the start |

### Image

The single best "hero" frame: the 3D object, title and pitch. Rendered as a still, not taken from a video frame, so it's sharp.

## 3. Safe zones for reels

Social apps cover parts of a vertical video with buttons and text. Keep all text and the main object inside the safe area:

- Top: keep about **14%** clear (about 270 px)
- Bottom: keep about **20%** clear (about 380 px)
- Right side: keep about **12%** clear (like buttons)

These are approximations. Verify them against current platform overlays.

## 4. Audio

- Default: a background track generated in code for each video, by mood (energetic, calm, techy). No music files, so no licences or copyright claims ([assets/music/LICENSES.md](../assets/music/LICENSES.md)).
- The user can choose "no music".
- Every video must also make sense **on mute**: all key messages are on-screen text.
- Music licences must allow use on social media (see [DECISIONS.md](DECISIONS.md)).

## 5. Captions (`captions.md`)

One section per platform. All captions follow the purpose and audience labels ([PROJECT-TYPES.md](PROJECT-TYPES.md)).

| Platform | Length | Style | Hashtags |
|---|---|---|---|
| LinkedIn | 80–200 words | hook line, short story (problem → what I built → result), 3–5 bullet features, CTA | 3–5 |
| Facebook | 40–100 words | casual, friendly, CTA | 0–3 |
| Instagram | 30–80 words | strong first line, emojis allowed, CTA | 5–10 |
| WhatsApp | 1–2 lines | short message + link | none |
| YouTube Shorts | title ≤ 70 characters + 1–2 line description | the hook as the title | 2–3 |

Rules:
- The first line must work alone (platforms cut off the rest behind "…more").
- Only real facts from the project.
- Include the link (repo, website or store) if one exists.
- Default language: English. Other languages on request (see [DECISIONS.md](DECISIONS.md)).

## 6. Output folder

```
<project>/shipshow-output/<project-name>-<YYYY-MM-DD>/
  post-4x5.mp4
  reel-1-walkthrough.mp4
  reel-2-teaser.mp4          (if made)
  image-4x5.png
  captions.md
  storyboard.json            (what was rendered; edit and re-render)
```

If the input was only an image, there is no project to write into, so the output goes to `~/ShipShow/<name>-<date>/` in the user's home folder ([DECISIONS.md](DECISIONS.md) D17).

A re-render after edits writes to a new folder with a `-v2`, `-v3` suffix, so earlier results are kept.

ShipShow adds `shipshow-output/` to the project's `.gitignore` **only if the user agrees**.
