# ShipShow for Codex

Codex uses the same MCP server and skill as the Claude Code plugin.

## Install

1. Get ShipShow (the repo includes the built server):
   ```bash
   git clone <shipshow repo> ~/shipshow
   ```
2. Add the MCP server to `~/.codex/config.toml` (use the absolute path on your computer):
   ```toml
   [mcp_servers.shipshow]
   command = "node"
   args = ["/home/you/shipshow/agent-plugins/claude-code/server/index.mjs"]
   startup_timeout_sec = 20
   tool_timeout_sec = 600   # rendering takes 1–3 minutes; the default timeout is too short
   ```
   Or: `codex mcp add shipshow -- node /home/you/shipshow/agent-plugins/claude-code/server/index.mjs`, then add `tool_timeout_sec = 600` to that entry.
3. Copy the skill:
   ```bash
   mkdir -p ~/.agents/skills
   cp -r ~/shipshow/agent-plugins/codex/skills/shipshow ~/.agents/skills/
   ```
   (or into `.agents/skills/` inside one project only)

## Use

In Codex, type `$shipshow` (optionally followed by a folder or image path), or ask "make a launch video for this project".

Requirements: Node.js 20 or newer. On first render ShipShow asks before downloading anything it needs (FFmpeg, and Chrome only if no Chrome or Edge is installed).
