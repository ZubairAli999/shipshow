# ShipShow: product spec

Status: draft v0.2 (2026-12-03)

## 1. The problem

Developers build projects but rarely promote them well. An eye-catching 3D video takes design skills, video tools and hours of work.

ShipShow is a plugin for AI coding agents (Claude Code, Codex, Cursor). The user gives it a **project folder**, an **image**, or both. The agent works out what the project is and creates **3D animated social media content** that is ready to post.

Why inside a coding agent: the agent can read and understand the project, so the user doesn't have to explain it. A tool like Canva can't do that.

## 2. Who uses it

| User | What they want from the post |
|---|---|
| Developer with a side project | show it off, get stars or users |
| Job seeker / student | portfolio piece for recruiters |
| Freelancer / agency | show client work, win new clients |
| Startup / indie maker | announce a launch or a new release |
| Open-source maintainer | attract users and contributors |

## 3. The user flow

```
User:   /shipshow ./my-project          (or an image path, or both)
Agent:  1. Scan: collects safe signals from the project (docs/AGENT-WORKFLOW.md)
        2. Understand: assigns 4 labels: type, purpose, industry, audience
        3. Pick content: name, pitch, features, screenshots, tech stack (real only)
        4. Pick a 3D scene from the scene library
        5. Write storyboard.json, then render on the user's computer
        6. Write captions for each platform
User:   reviews the files and asks for changes ("make it blue", "shorter")
User:   posts the files manually
```

## 4. Outputs (for each project)

| Output | Count | Format |
|---|---|---|
| Post video | 1 | MP4, square 1:1 or 4:5, short |
| Reel | 1–2 | MP4, vertical 9:16: walkthrough 20–30 s, optional teaser 10–15 s |
| Image | 1 | PNG, still 3D render |
| Captions | 1 per platform | `captions.md` |

Full details: [OUTPUTS.md](OUTPUTS.md).

## 5. The 4 labels

| Label | Decides |
|---|---|
| **Type** (82 types) | which 3D scene |
| **Purpose** (6) | caption style and call to action |
| **Industry** (16) | colours, icons, wording |
| **Audience** (5) | tone |

Full lists and detection rules: [PROJECT-TYPES.md](PROJECT-TYPES.md).

## 6. Scope

### In v1
- Input: project folder and/or image
- Agent classifies the project and fills the storyboard
- Local 3D rendering: post, 1–2 reels, image
- Captions for LinkedIn, Facebook, Instagram, WhatsApp
- Edit loop: the user asks for changes and the agent re-renders
- Claude Code first, then Codex, then Cursor

### Not in v1
- Auto-posting to social accounts
- Cloud rendering
- Auto-capturing screenshots by running the user's app (planned later)
- Custom user-made scenes

## 7. Principles

1. **Never invent.** Every feature, number or claim comes from the project or image.
2. **Private by default.** Rendering is local. Secrets are never read. Nothing is uploaded.
3. **The agent decides content; the renderer is deterministic.** The only contract between them is `storyboard.json`.
4. **Ask instead of guessing** when the agent is unsure (one short question).
5. **Always produce something.** Every scene has a fallback when screenshots or a logo are missing.

## 8. Documents

| Document | Contents |
|---|---|
| [PROJECT-TYPES.md](PROJECT-TYPES.md) | all 82 types, purposes, industries, audiences, detection rules |
| [SCENES.md](SCENES.md) | 16 3D scenes, style system, fallbacks |
| [OUTPUTS.md](OUTPUTS.md) | formats, timelines, safe zones, captions, output folder |
| [STORYBOARD.md](STORYBOARD.md) | the agent → renderer contract |
| [AGENT-WORKFLOW.md](AGENT-WORKFLOW.md) | step-by-step behaviour of the agent, privacy rules, edit loop |
| [ARCHITECTURE.md](ARCHITECTURE.md) | components, repo layout, MCP tools, tech choices |
| [IMPLEMENTATION-PLAN.md](IMPLEMENTATION-PLAN.md) | phases, tasks, done criteria |
| [DECISIONS.md](DECISIONS.md) | decided items and open questions |
