// S5 terminal and S6 code windows. Only real code from the storyboard is typed; nothing is invented.
import * as THREE from 'three';
import { easeOutBack, ramp } from '../anim.js';
import { appWindow, windowScreenSize } from '../devices.js';
import { MONO, canvasTexture, makeCanvas } from '../textures.js';
import type { Scene, SceneCtx, SceneState } from './common.js';

const SHELLS = new Set(['bash', 'sh', 'shell', 'zsh', 'console', 'powershell', 'ps1', 'pwsh', 'cmd', 'fish', 'terminal']);
const KEYWORDS = new Set(('import from export default const let var function return if else for while class new async await def fn pub use mod impl struct enum match let mut package func go type interface extends implements public private static void int string bool true false null None True False self this try catch except raise throw yield lambda with as in of print println require module').split(' '));

const COLORS = { text: '#E6EDF3', comment: '#8B949E', string: '#A5D6FF', keyword: '#FF7B72', number: '#79C0FF', fn: '#D2A8FF', prompt: '#7EE787', dim: '#848D97' }; // dim: 5.6:1 on #0D1117, 5.1:1 on #161B22

interface Token { text: string; color: string }

export function highlight(line: string, language: string): Token[] {
  const lang = language.toLowerCase();
  const commentStart = /^(python|py|ruby|rb|bash|sh|shell|zsh|yaml|yml|toml|r|perl|powershell|ps1|dockerfile|makefile|nix|elixir)$/.test(lang) ? '#' : /^(sql|lua|haskell|hs)$/.test(lang) ? '--' : '//';
  const tokens: Token[] = [];
  const re = /("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_][\w]*)|(\s+)|(.)/g;
  let rest = line;
  const ci = line.indexOf(commentStart);
  let comment = '';
  if (ci >= 0 && !/["'`]/.test(line.slice(0, ci))) { rest = line.slice(0, ci); comment = line.slice(ci); }
  for (const m of rest.matchAll(re)) {
    const [all, str, num, word] = m;
    if (str) tokens.push({ text: all, color: COLORS.string });
    else if (num) tokens.push({ text: all, color: COLORS.number });
    else if (word) {
      const next = rest[(m.index ?? 0) + all.length];
      tokens.push({ text: all, color: KEYWORDS.has(word) ? COLORS.keyword : next === '(' ? COLORS.fn : COLORS.text });
    } else tokens.push({ text: all, color: COLORS.text });
  }
  if (comment) tokens.push({ text: comment, color: COLORS.comment });
  return tokens;
}

function commentToken(language: string): string {
  return /^(python|py|ruby|rb|bash|sh|shell|zsh|yaml|yml|toml|r|perl|powershell|ps1)$/i.test(language) ? '#' : '//';
}

interface Line { tokens: Token[]; prefix?: Token }

/** Draws lines of text, typed character by character up to `chars`. */
class TextScreen {
  readonly texture: THREE.CanvasTexture;
  private readonly c: CanvasRenderingContext2D;
  private readonly canvas: HTMLCanvasElement;
  /** The font size actually used: `maxFont`, shrunk so the longest line and all lines fit (never clipped). */
  private readonly fontSize: number;
  constructor(private readonly lines: Line[], w: number, h: number, private readonly bg: string, maxFont: number, private readonly lineNumbers: boolean, renderer: THREE.WebGLRenderer) {
    const m = makeCanvas(w, h);
    this.canvas = m.canvas;
    this.c = m.ctx;
    this.texture = canvasTexture(this.canvas, renderer);
    // Everything below scales with the font size, so measure once at maxFont and scale down.
    m.ctx.font = `500 ${maxFont}px ${MONO}`;
    const widest = Math.max(0, ...lines.map((l) => m.ctx.measureText([l.prefix?.text ?? '', ...l.tokens.map((t) => t.text)].join('')).width));
    const left = lineNumbers ? maxFont * 3.2 : maxFont * 1.2;
    const needW = left + widest + maxFont * 0.55 + 4 + maxFont * 0.8; // text, cursor and a right margin
    const needH = maxFont * (1.1 + lines.length * 1.55 + 0.4);
    this.fontSize = Math.floor(maxFont * Math.min(1, m.canvas.width / needW, m.canvas.height / needH));
  }

  get totalChars(): number {
    return this.lines.reduce((n, l) => n + (l.prefix?.text.length ?? 0) + l.tokens.reduce((k, t) => k + t.text.length, 0) + 6, 0);
  }

  private lastKey = '';

  draw(chars: number, cursorOn: boolean): void {
    const key = `${Math.max(-1, Math.min(Math.floor(chars), this.totalChars + 1))}|${cursorOn}`;
    if (key === this.lastKey) return;
    this.lastKey = key;
    const { width: w, height: h } = this.canvas;
    const c = this.c;
    c.fillStyle = this.bg;
    c.fillRect(0, 0, w, h);
    c.font = `500 ${this.fontSize}px ${MONO}`;
    c.textBaseline = 'top';
    const lh = this.fontSize * 1.55;
    const x0 = this.lineNumbers ? this.fontSize * 3.2 : this.fontSize * 1.2;
    let left = chars;
    let y = this.fontSize * 1.1;
    let cursor: [number, number] | null = null;
    this.lines.forEach((line, i) => {
      if (left <= 0) return;
      let x = x0;
      if (this.lineNumbers) {
        c.fillStyle = COLORS.dim;
        c.fillText(String(i + 1).padStart(2, ' '), this.fontSize * 0.6, y);
      }
      for (const tok of [...(line.prefix ? [line.prefix] : []), ...line.tokens]) {
        if (left <= 0) break;
        const shown = tok.text.slice(0, Math.max(0, Math.floor(left)));
        left -= tok.text.length;
        c.fillStyle = tok.color;
        c.fillText(shown, x, y);
        x += c.measureText(shown).width;
      }
      cursor = [x, y];
      left -= 6; // a short pause at the end of each line
      y += lh;
    });
    if (cursorOn && cursor) {
      c.fillStyle = COLORS.prompt;
      c.fillRect(cursor[0] + 4, cursor[1], this.fontSize * 0.55, this.fontSize * 1.1);
    }
    this.texture.needsUpdate = true;
  }
}

/** Canvas size (width, height) for an appWindow(w, h) screen, `height` px tall, matching the screen's aspect. */
function canvasFor(w: number, h: number, height: number): [number, number] {
  const s = windowScreenSize(w, h);
  return [Math.round(height * s.w / s.h), height];
}

function typingProgress(ctx: SceneCtx, s: SceneState, totalChars: number): number {
  const start = (ctx.plan.beats.find((b) => b.name === 'reveal' || b.name === 'title' || b.name === 'wow')?.start ?? 0) + 0.8;
  const end = ctx.plan.beats.find((b) => b.name === 'cta')?.start ?? ctx.plan.duration;
  const speed = Math.max(28, totalChars / Math.max(1, end - start - 1));
  return ctx.plan.framing.kind === 'image' ? totalChars : (s.t - start) * speed;
}

export async function s5Terminal(ctx: SceneCtx): Promise<Scene> {
  const code = ctx.sb.content.code;
  const lines: Line[] = [];
  if (code) {
    const shell = SHELLS.has(code.language.toLowerCase());
    for (const raw of code.snippet.split('\n')) {
      const trimmed = raw.replace(/^\s*[$>]\s?/, '');
      const isComment = trimmed.trim().startsWith('#');
      lines.push({ prefix: shell && !isComment && trimmed.trim() ? { text: '$ ', color: COLORS.prompt } : undefined, tokens: highlight(shell ? trimmed : raw, code.language) });
    }
  } else {
    // Fallback: the name and the feature texts as plain list lines. No invented commands or output.
    lines.push({ tokens: [{ text: `# ${ctx.sb.project.name}`, color: COLORS.comment }] });
    for (const f of ctx.sb.content.features) lines.push({ prefix: { text: '✓ ', color: COLORS.prompt }, tokens: [{ text: f.text, color: COLORS.text }] });
  }
  const screen = new TextScreen(lines, ...canvasFor(3.8, 2.55, 860), '#0D1117', 44, false, ctx.stage.renderer);
  const win = appWindow(screen.texture, 3.8, 2.55, '#1F242C', '#161B22');
  win.group.rotation.x = -0.08;
  return {
    object: win.group,
    size: { w: 4.0, h: 2.8 },
    floating: true,
    note: code ? undefined : 'S5 without code: the terminal lists the feature texts (no invented commands).',
    update(s) {
      screen.draw(typingProgress(ctx, s, screen.totalChars), Math.floor(s.t * 2) % 2 === 0 || ctx.plan.framing.kind === 'image');
      win.group.rotation.y = -0.18 + Math.sin(s.t * 0.35) * 0.1;
    },
  };
}

export async function s6CodeWindows(ctx: SceneCtx): Promise<Scene> {
  const code = ctx.sb.content.code;
  const lang = code?.language ?? 'js';
  const cmt = commentToken(lang);
  const featureLines: Line[] = ctx.sb.content.features.map((f) => ({ tokens: [{ text: `${cmt} ${f.text}`, color: COLORS.comment }] }));
  const mainLines: Line[] = code ? code.snippet.split('\n').map((l) => ({ tokens: highlight(l, lang) })) : featureLines;
  const sideLines: Line[] = code ? featureLines : ctx.sb.content.techStack.map((tech) => ({ tokens: [{ text: `${cmt} ${tech}`, color: COLORS.comment }] }));

  const main = new TextScreen(mainLines, ...canvasFor(3.6, 2.45, 900), '#0D1117', 42, true, ctx.stage.renderer);
  const mainWin = appWindow(main.texture, 3.6, 2.45, '#1F242C', '#161B22');
  const group = new THREE.Group();
  group.add(mainWin.group);
  let side: { screen: TextScreen; win: ReturnType<typeof appWindow> } | undefined;
  if (sideLines.length > 0) {
    const screen = new TextScreen(sideLines, ...canvasFor(2.4, 1.75, 700), '#161B22', 40, true, ctx.stage.renderer);
    const win = appWindow(screen.texture, 2.4, 1.75, '#262C36', '#1C2128');
    win.group.position.set(-1.3, 0.75, -0.9);
    win.group.rotation.y = 0.3;
    group.add(win.group);
    side = { screen, win };
    screen.draw(9999, false);
  }
  mainWin.group.position.set(0.35, -0.2, 0);
  return {
    object: group,
    size: { w: 4.6, h: 3.3 },
    floating: true,
    note: code ? undefined : 'S6 without code: the editor shows the feature texts as comments.',
    update(s) {
      main.draw(typingProgress(ctx, s, main.totalChars), Math.floor(s.t * 2) % 2 === 0);
      group.rotation.y = -0.15 + Math.sin(s.t * 0.3) * 0.1;
      if (side) side.win.group.position.y = 0.75 + Math.sin(s.t * 0.6) * 0.06 + (1 - ramp(s.enter, 0.3, 1, easeOutBack)) * 1.2;
    },
  };
}
