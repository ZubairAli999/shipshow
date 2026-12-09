// Entry point of the bundled server (agent-plugins/*/server/index.mjs).
import { main } from './index.js';

main().catch((e: unknown) => {
  process.stderr.write(`ShipShow MCP server failed: ${(e as Error).stack ?? String(e)}\n`);
  process.exit(1);
});
