// Smoke test for a real render: ShipShow renders an image and a post video about this repository.
// Used by CI to check headless Chrome (WebGL) and FFmpeg on Windows, macOS and Linux.
// Usage: node scripts/smoke-render.mjs [out-folder]
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.resolve(process.argv[2] ?? path.join(os.tmpdir(), 'shipshow-smoke'));
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

// Every fact below is from README.md in this repository.
const storyboard = {
  version: 1,
  input: { root: repo.replace(/\\/g, '/'), kind: 'project' },
  project: {
    name: 'ShipShow',
    pitch: 'Turn any project into 3D social media content',
    logo: 'agent-plugins/claude-code/.claude-plugin/icon.png',
  },
  labels: { type: '23', purpose: 'open-source', industry: 'developer-tools', audience: 'developers' },
  scene: 'S11',
  content: {
    features: [
      { text: '1 post video, square or 4:5', icon: 'video' },
      { text: '1–2 vertical reels, 9:16', icon: 'smartphone' },
      { text: 'A still 3D image', icon: 'image' },
      { text: 'Captions for each platform', icon: 'message-circle' },
      { text: 'Renders on your own computer', icon: 'monitor' },
    ],
    techStack: ['Three.js', 'FFmpeg'],
  },
  cta: { text: 'Star on GitHub', url: 'https://github.com/ZubairAli999/shipshow' },
  style: { mood: 'techy', music: true },
  outputs: { post: '4:5', reels: 1, image: true },
  sources: {
    'project.name': 'README.md',
    'project.pitch': 'README.md',
    'content.features[0]': 'README.md',
    'content.features[1]': 'README.md',
    'content.features[2]': 'README.md',
    'content.features[3]': 'README.md',
    'content.features[4]': 'README.md',
    'content.techStack': 'README.md',
    'cta.url': 'README.md',
  },
};
const file = path.join(out, 'smoke-storyboard.json');
fs.writeFileSync(file, JSON.stringify(storyboard, null, 2));

const run = (...args) => {
  const r = spawnSync(process.execPath, [path.join(repo, 'scripts/dev-render.mjs'), ...args], { stdio: 'inherit' });
  if (r.status !== 0) process.exit(r.status ?? 1);
};
run('--setup');
run(file, '--out', out, '--only', 'image,post');

for (const [name, minBytes] of [['image-4x5.png', 50_000], ['post-4x5.mp4', 200_000]]) {
  const p = path.join(out, name);
  const size = fs.existsSync(p) ? fs.statSync(p).size : 0;
  if (size < minBytes) { console.error(`Smoke render failed: ${name} is ${size} bytes (expected at least ${minBytes}).`); process.exit(1); }
  console.log(`ok ${name} (${Math.round(size / 1024)} KB)`);
}
