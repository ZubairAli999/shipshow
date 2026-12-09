// Builds the agent plugins: bundles the MCP server (one file, no install step) and copies the renderer
// page, fonts and licences next to it. Codex and Cursor get a copy of the same skill.
// Usage: node scripts/build-plugin.mjs   (run scripts/build-web.mjs first, or `npm run build`)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const r = (...p) => path.join(repo, ...p);
const web = r('packages/renderer/dist/web');
if (!fs.existsSync(path.join(web, 'app.js'))) throw new Error('Run `npm run build:web` first.');

const plugin = r('agent-plugins/claude-code');
const server = path.join(plugin, 'server');
fs.rmSync(server, { recursive: true, force: true });
fs.mkdirSync(server, { recursive: true });

const result = await esbuild.build({
  entryPoints: [r('packages/mcp-server/src/bin.ts')],
  metafile: true,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  outfile: path.join(server, 'index.mjs'),
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  legalComments: 'external',
  logLevel: 'warning',
});
fs.cpSync(web, path.join(server, 'web'), { recursive: true });

// Licences of everything bundled.
const lic = path.join(server, 'licenses');
fs.mkdirSync(lic, { recursive: true });
for (const f of ['fonts/INTER-OFL.txt', 'fonts/JETBRAINS-MONO-OFL.txt', 'icons/LUCIDE-LICENSE.txt']) {
  fs.copyFileSync(r('assets', f), path.join(lic, path.basename(f)));
}
// Every npm package inside the server bundle (from the metafile) plus three (inside web/app.js).
const pkgs = new Set(['three']);
for (const input of Object.keys(result.metafile.inputs)) {
  const m = input.replace(/\\/g, '/').match(/node_modules\/((?:@[^/]+\/)?[^/]+)\//g);
  if (m) pkgs.add(m[m.length - 1].replace(/^node_modules\//, '').replace(/\/$/, ''));
}
const rows = [];
for (const pkg of [...pkgs].sort()) {
  const dir = r('node_modules', pkg);
  const meta = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
  rows.push(`| ${pkg} | ${meta.version} | ${typeof meta.license === 'string' ? meta.license : JSON.stringify(meta.license)} |`);
  const file = fs.readdirSync(dir).find((n) => /^licen[cs]e/i.test(n));
  if (file) fs.copyFileSync(path.join(dir, file), path.join(lic, `${pkg.replace('@', '').replace('/', '-')}-LICENSE.txt`));
}
fs.writeFileSync(path.join(lic, 'THIRD-PARTY.md'), [
  '# Third-party code and assets in this plugin', '',
  'Fonts: Inter and JetBrains Mono (SIL OFL 1.1). Icons: Lucide (ISC). Music: generated in code by ShipShow (no samples).',
  'Packages without a licence file are covered by the licence named below; their notices are in ../index.mjs.LEGAL.txt.', '',
  '| Package | Version | Licence |', '|---|---|---|', ...rows, '',
].join('\n'));

// Same skill for Codex and Cursor.
const skill = path.join(plugin, 'skills/shipshow/SKILL.md');
for (const dir of ['agent-plugins/codex/skills/shipshow', 'agent-plugins/cursor/skills/shipshow']) {
  fs.mkdirSync(r(dir), { recursive: true });
  fs.copyFileSync(skill, r(dir, 'SKILL.md'));
}

const kb = Math.round(fs.statSync(path.join(server, 'index.mjs')).size / 1024);
console.log(`Built ${path.relative(repo, server)} (index.mjs ${kb} KB) and copied the skill to codex/ and cursor/`);
