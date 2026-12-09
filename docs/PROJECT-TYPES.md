# Project types and labels

The agent gives each project 4 labels:

| Label | Decides | Example |
|---|---|---|
| **Type** | which 3D scene ([SCENES.md](SCENES.md)) | #12 Cross-platform app → S2 phones |
| **Purpose** | caption and call to action | Launch → "Introducing…" + "Try it" |
| **Industry** | colours, icons, wording | Health → green and blue, heart icons |
| **Audience** | tone | recruiters, customers, or developers |

## 1. Types (70 code types + 12 image and document types)

"Recognised by" lists the signals the agent looks for. One strong signal (a framework manifest) beats several weak ones (words in the README).

### 1. Web (10)
| # | Type | Recognised by | Scene |
|---|---|---|---|
| 1 | Web app / SaaS | React, Vue, Next.js, Angular or Svelte; login or dashboard | S1 |
| 2 | E-commerce store | cart, checkout, Stripe, Shopify, WooCommerce | S1 + product cards |
| 3 | Landing page | single page, marketing copy, no backend | S1 (scroll) |
| 4 | Portfolio / personal site | "about me", projects section, resume | S1 or S10 |
| 5 | Blog / docs site | Hugo, Jekyll, Docusaurus, Astro, markdown posts | S15 |
| 6 | Admin panel / internal tool | tables, CRUD, roles | S1 |
| 7 | Social / chat / community app | feeds, Socket.IO, realtime messages | S1 + S12 |
| 8 | Marketplace / booking app | listings, calendar, payments | S1 |
| 9 | CMS / WordPress theme | `style.css` theme header, `functions.php` | S1 |
| 10 | PWA | `manifest.webmanifest`, service worker | S1 + S2 |

### 2. Mobile and devices (5)
| # | Type | Recognised by | Scene |
|---|---|---|---|
| 11 | Native mobile app | `android/`, `ios/`, Swift or Kotlin | S2 |
| 12 | Cross-platform app | Flutter (`pubspec.yaml`), React Native, Expo (`app.json`) | S2 (iOS + Android) |
| 13 | Wearable app | watchOS, Wear OS | S4 |
| 14 | TV app | tvOS, Android TV | S4 |
| 15 | Car app | Android Auto, CarPlay | S4 |

### 3. Desktop and system (5)
| # | Type | Recognised by | Scene |
|---|---|---|---|
| 16 | Desktop app | Electron, Tauri (`tauri.conf.json`), WPF, Qt, SwiftUI for macOS | S3 |
| 17 | System utility / tray app | tray icon, OS APIs | S3 |
| 18 | Scripts / automation | `.sh`, `.ps1`, `.py` scripts, cron | S5 |
| 19 | Dotfiles / config setup | `.bashrc`, `.zshrc`, nvim config | S5 |
| 20 | OS / kernel / driver | low-level C or Rust, bootloader | S8 |

### 4. Extensions, plugins and bots (8)
| # | Type | Recognised by | Scene |
|---|---|---|---|
| 21 | Browser extension | `manifest.json` with `manifest_version` | S11 (browser) |
| 22 | Code editor extension | `engines.vscode`, JetBrains `plugin.xml` | S11 (editor) |
| 23 | AI agent plugin / skill | `.claude-plugin/`, `SKILL.md`, `AGENTS.md`, Cursor rules | S11 + S12 |
| 24 | MCP server | MCP SDK dependency, tool definitions | S7 + S11 |
| 25 | App plugin | Figma, Obsidian, Shopify app, WordPress plugin | S11 |
| 26 | Chat bot | Discord, Telegram, Slack or WhatsApp bot SDK | S12 |
| 27 | Game mod | Minecraft (Forge or Fabric), Roblox scripts | S14 |
| 28 | Automation workflow | n8n, Zapier or Make exports | S7 |

### 5. Backend and APIs (7)
| # | Type | Recognised by | Scene |
|---|---|---|---|
| 29 | REST API | Express, FastAPI, Django, Spring, Laravel | S7 |
| 30 | GraphQL API | `.graphql` schema, Apollo | S7 |
| 31 | Microservices | multiple services, `docker-compose` | S8 |
| 32 | Realtime server | WebSocket, Socket.IO, WebRTC | S7 |
| 33 | Auth / payment service | OAuth, JWT, Stripe webhooks | S7 |
| 34 | Database / storage engine | storage code, query engine | S8 |
| 35 | Message queue / event system | Kafka, RabbitMQ, Redis streams | S7 |

### 6. Developer tools (8)
| # | Type | Recognised by | Scene |
|---|---|---|---|
| 36 | Library / package | published to npm, PyPI, crates or NuGet; exports code, no app | S6 |
| 37 | SDK | API client, several languages | S6 |
| 38 | Framework | plugin system, docs, starters | S6 + S8 |
| 39 | CLI tool | `bin` field, click, cobra, clap | S5 |
| 40 | Build or test tool | linter, bundler, test runner | S5 |
| 41 | Programming language / compiler | lexer, parser, grammar files | S6 |
| 42 | Template / starter kit | "boilerplate", "starter", "template" | S6 + S1 |
| 43 | UI component library | Storybook, design tokens | S10 |

### 7. AI and data (8)
| # | Type | Recognised by | Scene |
|---|---|---|---|
| 44 | LLM app / chatbot | OpenAI or Anthropic SDK, prompts | S12 |
| 45 | AI agent | tool calling, agent loop, LangChain | S7 + S12 |
| 46 | RAG / search app | vector database, embeddings | S7 |
| 47 | ML model / training | PyTorch, TensorFlow, `.pt` or `.onnx` | S7 (neural flow) |
| 48 | Computer vision | OpenCV, YOLO, image datasets | S7 (image in → boxes out) |
| 49 | Data pipeline / ETL | Airflow, dbt, Spark | S7 |
| 50 | Data analysis / dashboard | notebooks, Streamlit, Power BI | S9 |
| 51 | Scraper / crawler | Scrapy, Puppeteer, BeautifulSoup | S7 |

### 8. Games and creative (7)
| # | Type | Recognised by | Scene |
|---|---|---|---|
| 52 | 2D game | Phaser, Pygame, Godot 2D | S14 |
| 53 | 3D game | Unity (`ProjectSettings/`), Unreal (`.uproject`), Godot 3D | S14 |
| 54 | VR / AR / XR | WebXR, Unity XR, ARKit or ARCore | S14 + headset |
| 55 | Generative art / shaders | p5.js, `.glsl`, Three.js art | S10 |
| 56 | Music / audio app | Web Audio, DAW plugins, MIDI | S13 + waveform |
| 57 | Video / animation project | Remotion, After Effects, Blender files | S14 |
| 58 | Interactive story / quiz | Twine, quiz data | S1 |

### 9. Hardware and embedded (5)
| # | Type | Recognised by | Scene |
|---|---|---|---|
| 59 | IoT device | ESP32, MQTT, sensors | S13 + data flow |
| 60 | Embedded firmware | Arduino `.ino`, PlatformIO (`platformio.ini`), STM32 | S13 (board) |
| 61 | Robotics | ROS, motor control | S13 |
| 62 | Drone | PX4, ArduPilot | S13 |
| 63 | 3D print / CAD | `.stl`, `.step`, `.scad` | S13 |

### 10. Blockchain and Web3 (3)
| # | Type | Recognised by | Scene |
|---|---|---|---|
| 64 | Smart contract | Solidity, Hardhat, Foundry | S8 (chain) |
| 65 | dApp | wallet connect, ethers.js | S1 + S8 |
| 66 | NFT / token project | ERC-721 or ERC-20, metadata | S10 |

### 11. Infrastructure and security (4)
| # | Type | Recognised by | Scene |
|---|---|---|---|
| 67 | Cloud infrastructure | Terraform, CloudFormation, Pulumi | S8 |
| 68 | Containers / Kubernetes | Dockerfile, Helm, k8s YAML | S8 |
| 69 | CI/CD pipeline | GitHub Actions, GitLab CI | S7 |
| 70 | Security tool | scanners, CTF code, auth hardening | S5 |

### 12. Image-only inputs, no code (8)
| # | Type | Recognised by | Scene |
|---|---|---|---|
| A | App screenshot | UI in the image | S1 (wide) or S2 (tall) |
| B | UI/UX design | Figma export, mockups | S10 |
| C | Logo / branding | logo on a plain background | S16 |
| D | Illustration / artwork | drawing, painting | S10 |
| E | Product render | an image of a 3D model or render (ShipShow shows the image; it doesn't load `.glb`/`.blend` files) | S13 |
| F | Product photo | physical product | S13 |
| G | Poster / flyer | text-heavy design | S10 |
| H | Diagram / architecture | boxes and arrows | S8 |

### 13. Documents and knowledge (4)
| # | Type | Recognised by | Scene |
|---|---|---|---|
| I | Docs / handbook | mostly `.md` files | S15 |
| J | Ebook / course | chapters, lessons | S15 |
| K | Research paper | LaTeX, `.bib`, PDF | S15 + S9 |
| L | Tutorial / learning repo | "learn", exercises, examples | S6 |

### Fallback
If no type fits with confidence, the agent asks the user once. If the user doesn't know, use **S16 logo reveal** with feature cards.

## 2. Purposes (6)

| Purpose | How the agent guesses | Caption style | Call to action |
|---|---|---|---|
| Launch | first release, new repo, "v1.0" | exciting, "Introducing…" | "Try it" + link |
| Update / release | new git tag, changelog entry | "What's new in v2…" | "Update now" |
| Portfolio | personal repo, demo or course project | "I built…" + skills used | "Open to work" / "DM me" |
| Client work | company name, private repo | case study: problem → solution | "Need one? Contact me" |
| Open source | MIT or Apache licence, CONTRIBUTING file | community tone | "Star it" / "Contribute" |
| Learning / tutorial | learning repo, notes, examples | "Here's how X works" | "Follow for more" |

Purpose changes the **caption and call to action only**, never the scene.

## 3. Industries (16)

Industry sets the **default colours and icons** when the project has no brand colours of its own.

| Industry | Default palette (primary / accent) | Icon hints |
|---|---|---|
| Education | blue / yellow | book, cap |
| Health | teal / green | heart, pulse |
| Finance / fintech | navy / gold | chart, coin |
| E-commerce | orange / purple | cart, bag |
| Social | pink / blue | chat, people |
| Productivity | indigo / mint | check, calendar |
| Entertainment | red / purple | play, star |
| Travel | sky blue / sand | plane, map pin |
| Food | red / cream | plate, leaf |
| Real estate | dark green / beige | house, key |
| Sports / fitness | lime / black | bolt, timer |
| Government | navy / white | building, shield |
| Non-profit | warm orange / teal | hands, heart |
| Developer tools | dark grey / electric blue | code, terminal |
| Gaming | neon purple / cyan | controller, trophy |
| Other | brand-neutral blue / grey | sparkle |

Exact hex values are defined in the renderer theme file and must pass contrast checks (text on background ≥ 4.5:1).

## 4. Audiences (5)

| Audience | Tone | Focus |
|---|---|---|
| Recruiters | professional, confident | skills, tech stack, impact |
| Customers / end users | friendly, simple, no jargon | benefits, ease of use |
| Developers | technical, direct | how it works, install command, performance |
| Investors | bold, concise | problem, traction, vision |
| General public | fun, short | the "wow" moment |

## 5. Detection rules

1. **Order of evidence:** manifests and config files → folder structure → dependencies → README → image content.
2. **Several types in one repo:** the main type is the one with a user-facing UI, if there is one. Mention the others in the caption ("web app + API").
3. **Monorepo:** list the packages and pick the main product. If there are several, ask the user which one.
4. **Image only:** classify the image with group 12. A screenshot that is taller than wide is a mobile app (S2); wider than tall is web or desktop (S1 or S3).
5. **Folder + image:** classify from the folder, and use the image as the main screenshot or logo.
6. **Confidence:** if the top two types point to different scenes and evidence is weak, ask one question.
7. **Purpose, industry and audience** are inferred, and shown to the user in the summary before rendering so they can correct them.
8. **Types with two scenes** ("S1 or S3", "S15 + S9"): the first scene is the type's scene; the others are allowed alternatives (`alsoFits` in `list_scenes`).

## 6. Label values in `storyboard.json`

| Label | Values |
|---|---|
| `type` | `"1"`–`"70"`, `"A"`–`"L"` |
| `purpose` | `launch`, `update`, `portfolio`, `client`, `open-source`, `tutorial` |
| `industry` | `education`, `health`, `finance`, `ecommerce`, `social`, `productivity`, `entertainment`, `travel`, `food`, `real-estate`, `sports`, `government`, `non-profit`, `developer-tools`, `gaming`, `other` |
| `audience` | `recruiters`, `customers`, `developers`, `investors`, `public` |

The code source of truth is `packages/shared/src/labels.ts`; `list_scenes` returns all of it to the agent.
