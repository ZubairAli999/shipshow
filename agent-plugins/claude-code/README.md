# ShipShow for Claude Code

## Install

```
/plugin marketplace add ZubairAli999/shipshow
/plugin install shipshow@shipshow
```

For development: `claude --plugin-dir ./agent-plugins/claude-code`.

## Use

```
/shipshow:shipshow                 # the current folder
/shipshow:shipshow ./my-app        # a project folder
/shipshow:shipshow ./shot.png      # one image
/shipshow:shipshow ./my-app ./shot.png
```

Or just ask: "make a launch video for this project".

## What's inside

- `.claude-plugin/plugin.json`: the plugin manifest
- `.mcp.json`: starts the MCP server (`node server/index.mjs`)
- `skills/shipshow/SKILL.md`: the workflow the agent follows
- `server/`: the built MCP server, renderer page, fonts and licences (made by `npm run build` in the repo root; no install step needed)
