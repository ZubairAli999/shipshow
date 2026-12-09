# 3D scene library

Each project type maps to one scene ([PROJECT-TYPES.md](PROJECT-TYPES.md)). 16 scenes cover all 82 types.

## 1. Scene list

| Code | Scene | Main elements | Needs | Fallback when input is missing |
|---|---|---|---|---|
| S1 | Laptop / browser | 3D laptop or floating browser window, screenshot on screen, page scroll | wide screenshots | feature cards on the screen (no fake UI) |
| S2 | Phones | 1–3 phones rotating, screens swiping | tall screenshots | S16 logo reveal + feature cards |
| S3 | Monitor / desktop | 3D monitor, app window opens | wide screenshots | same as S1 |
| S4 | Watch / TV / car | the device in 3D with the screen | screenshot | S16 |
| S5 | Terminal | 3D terminal, commands typed, output appears | real commands from README | install + help command only |
| S6 | Code windows | floating editor windows with code, syntax colours | real code snippet from README | install command + package name |
| S7 | Flow | input → process → output boxes, particles moving along arrows | flow steps (from README or code) | 3 generic steps named from features |
| S8 | Architecture blocks | 3D blocks (services, cloud, chain) connecting; a chain of 4+ blocks wraps into 2 rows | component names | blocks named from tech stack |
| S9 | Charts | 3D bars and lines rising; heights are proportional only when every value is a plain number in the same unit, otherwise all bars are equal and the value labels carry the meaning | real numbers (if any) | shape-only charts with no numbers |
| S10 | Gallery | framed images in 3D space, camera flies past | 1+ images | S16 |
| S11 | Plugin snap-in | host app (browser, editor, Figma…) with the plugin panel sliding in | screenshot of plugin | host app outline + feature cards |
| S12 | Chat bubbles | 3D chat bubbles appearing, typing dots | real example conversation | feature cards as bubbles |
| S13 | Object turntable | 3D object rotating on a pedestal | 3D model or product photo | photo on a rotating card |
| S14 | Game / world fly-through | screenshots or clips as layered 3D planes, fast camera | game screenshots | S16 + title |
| S15 | Book / pages | document opens, pages turn | doc titles / headings | S16 |
| S16 | Logo reveal | logo assembles from pieces, light sweep | logo (or project name) | name as 3D text |

**Rule: never fake UI.** If there is no screenshot, a scene must use its fallback. It must never draw an invented app screen.

## 2. Build order

| Priority | Scenes | Why |
|---|---|---|
| 1 | S1, S16 | most common type + universal fallback |
| 2 | S2, S5, S6, S7 | mobile, CLI, library, API/AI cover most of the rest |
| 3 | S10, S11, S12, S13 | images, plugins, bots, objects |
| 4 | S3, S4, S8, S9, S14, S15 | the rest |

All 16 are built (`packages/renderer/src/web/scenes/`).

## 3. Shared building blocks

Every scene is made from these shared parts, so scenes look consistent:

| Block | Description |
|---|---|
| Background | gradient or soft 3D environment in the theme colours |
| Title | project name, 3D text or flat text with depth shadow |
| Pitch line | one sentence under the title |
| Feature card | icon + short text, flies in, 3–5 per video |
| Tech badge | small pill with a technology name, orbits or lines up |
| Logo | project logo; if none, a monogram from the name |
| CTA end card | call to action + link + logo |
| Hook | the first 2 s of each reel, big text (the hook line, else the pitch) |

## 4. Style system

- **Colours:** brand colours if found (logo, CSS variables, Tailwind config, app theme). Otherwise the industry default palette.
- **Fonts:** Inter for headings and body, JetBrains Mono for code; both SIL OFL, bundled.
- **Motion:** smooth easing, no shaking or flashing (safe for people sensitive to flashing).
- **Contrast:** text ≥ 4.5:1 against its background.
- **Device models:** built from simple 3D shapes in code (rounded boxes), so no third-party model licences are needed.

## 5. Layouts per format

Every scene supports 3 framings:

| Format | Framing |
|---|---|
| 1:1 / 4:5 post | object centred, title above, features beside or below |
| 9:16 reel | object in the middle third, text in safe zones (see [OUTPUTS.md](OUTPUTS.md)) |
| Image | single hero frame: object + title + pitch, no motion |

## 6. Adding a new scene

A scene must:
1. accept the standard storyboard fields ([STORYBOARD.md](STORYBOARD.md))
2. support all 3 framings
3. define its fallback when input is missing
4. use only bundled, open-licence assets
5. render under the time budget (see [ARCHITECTURE.md](ARCHITECTURE.md))
