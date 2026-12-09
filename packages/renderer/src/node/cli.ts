// Development CLI: shipshow-render storyboard.json [--out ./out] [--only post,image] [--setup]
import fs from 'node:fs';
import path from 'node:path';
import type { CompositionId } from '@shipshow/shared';
import { SetupNeededError, StoryboardError, renderStoryboard, setup } from './index.js';

async function main(argv: string[]): Promise<number> {
  const args = [...argv];
  const flag = (name: string) => {
    const i = args.indexOf(name);
    if (i < 0) return undefined;
    const v = args[i + 1];
    args.splice(i, 2);
    return v;
  };
  if (args.includes('--setup')) {
    const s = await setup((m) => console.log(m));
    console.log(s.missing.length === 0 ? 'Ready.' : `Still missing: ${s.missing.join(', ')}`);
    return 0;
  }
  const out = flag('--out');
  const only = flag('--only')?.split(',') as CompositionId[] | undefined;
  const workers = flag('--workers');
  const file = args[0];
  if (!file) {
    console.error('Usage: shipshow-render <storyboard.json> [--out <folder>] [--only post,walkthrough,teaser,image] [--workers n]\n       shipshow-render --setup');
    return 2;
  }
  const raw: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
  try {
    const r = await renderStoryboard(raw, {
      ...(out ? { outputDir: path.resolve(out) } : {}),
      ...(only ? { only } : {}),
      ...(workers ? { workers: Number(workers) } : {}),
      onProgress: (m) => process.stdout.write(`\r${m.padEnd(50)}`),
    });
    process.stdout.write('\n');
    for (const f of r.files) console.log(`  ${path.relative(process.cwd(), f.path)}`);
    for (const w of [...r.warnings, ...r.notes]) console.log(`  note: ${w}`);
    console.log(`Done in ${r.renderSeconds} s (GPU: ${r.gpu ?? 'unknown'})`);
    return 0;
  } catch (e) {
    if (e instanceof StoryboardError) { console.error(e.message); return 1; }
    if (e instanceof SetupNeededError) { console.error(`${e.message}\nRun: shipshow-render --setup`); return 3; }
    throw e;
  }
}

process.exitCode = await main(process.argv.slice(2));
