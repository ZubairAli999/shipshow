# ShipShow for Cursor

Cursor uses the same MCP server and skill as the Claude Code plugin.

## Install

1. Get ShipShow (the repo includes the built server):
   ```bash
   git clone <shipshow repo> ~/shipshow
   ```
2. Add the MCP server to `~/.cursor/mcp.json` (all projects) or `.cursor/mcp.json` (one project). Use the absolute path on your computer:
   ```json
   {
     "mcpServers": {
       "shipshow": {
         "type": "stdio",
         "command": "node",
         "args": ["/home/you/shipshow/agent-plugins/claude-code/server/index.mjs"]
       }
     }
   }
   ```
3. Copy the skill:
   ```bash
   mkdir -p ~/.agents/skills
   cp -r ~/shipshow/agent-plugins/cursor/skills/shipshow ~/.agents/skills/
   ```
   (or into `.cursor/skills/` inside one project)
4. In Cursor settings → MCP, check that `shipshow` is enabled and shows 8 tools.

## Use

In the Cursor agent chat, type `/shipshow` (optionally followed by a folder or image path), or ask "make a launch video for this project".

Images: the skill uses the `view_images` tool to look at screenshots, so it works even where the agent can't open image files itself.

Requirements: Node.js 20 or newer. On first render ShipShow asks before downloading anything it needs (FFmpeg, and Chrome only if no Chrome or Edge is installed).
