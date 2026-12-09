// S10 gallery, S12 chat, S13 turntable, S14 fly-through, S15 book.
import * as THREE from 'three';
import { clamp, easeInOut, easeOut, easeOutBack, ramp } from '../anim.js';
import { panel, roundedPlane, roundedSlab } from '../devices.js';
import { FONT, canvasTexture, drawFitted, fitFont, makeCanvas, roundRect, wrapText } from '../textures.js';
import { type Scene, type SceneCtx, labelTexture, setOpacity } from './common.js';
import { logoReveal } from './logo.js';

function imageTexture(ctx: SceneCtx, i: number, maxSide = 1400): { tex: THREE.CanvasTexture; aspect: number } {
  const im = ctx.shots[i]!;
  const k = Math.min(1, maxSide / Math.max(im.width, im.height));
  const { canvas, ctx: c } = makeCanvas(Math.max(8, im.width * k), Math.max(8, im.height * k));
  drawFitted(c, im, 0, 0, canvas.width, canvas.height, 'cover');
  return { tex: canvasTexture(canvas, ctx.stage.renderer), aspect: im.width / im.height };
}

export async function s10Gallery(ctx: SceneCtx): Promise<Scene> {
  if (ctx.shots.length === 0) {
    const scene = await logoReveal(ctx);
    return { ...scene, note: 'S10 without images: S16 logo reveal.' };
  }
  const group = new THREE.Group();
  const frames: THREE.Object3D[] = [];
  const n = ctx.shots.length;
  ctx.shots.forEach((_, i) => {
    const { tex, aspect } = imageTexture(ctx, i);
    const h = 2.0, w = Math.min(3.2, h * aspect);
    const fh = w / aspect;
    const frame = panel(tex, w, fh, 0.05, 0.08, '#F4F1EA');
    frames.push(frame);
    group.add(frame);
  });
  return {
    object: group,
    size: { w: 3.6, h: 2.6 },
    floating: true,
    autoFit: false,
    update(s) {
      // The camera "flies past" the framed images: each one takes its turn in the centre. It travels
      // 0 → n-1 and back (holding briefly on each image), so no frame ever wraps from one side to the other.
      let focus = 0;
      if (ctx.plan.framing.kind !== 'image' && n > 1) {
        const seg = Math.max(0, s.t) / 2.4; // one image step every 2.4 s
        const k = Math.floor(seg), u = seg - k;
        const step = easeInOut(clamp((u - 0.35) / 0.65));
        const cycle = 2 * (n - 1);
        const at = (j: number) => { const p = ((j % cycle) + cycle) % cycle; return p <= n - 1 ? p : cycle - p; };
        focus = at(k) + (at(k + 1) - at(k)) * step;
      }
      frames.forEach((f, i) => {
        const d = i - focus;
        f.position.set(d * 2.6, Math.sin(i * 1.7) * 0.15, -Math.abs(d) * 1.6);
        // A single image doesn't travel; it turns gently instead.
        f.rotation.y = -d * 0.45 + (n === 1 && ctx.plan.framing.kind !== 'image' ? Math.sin(s.t * 0.4) * 0.12 : 0);
        setOpacity(f, clamp(1.4 - Math.abs(d) * 0.55) * ramp(s.enter, i * 0.1, i * 0.1 + 0.5));
      });
    },
  };
}

export async function s13Turntable(ctx: SceneCtx): Promise<Scene> {
  const group = new THREE.Group();
  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.6, 0.35, 64), new THREE.MeshStandardMaterial({ color: '#1F2630', roughness: 0.35, metalness: 0.4 }));
  pedestal.position.y = -1.3;
  group.add(pedestal);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.03, 12, 96), new THREE.MeshBasicMaterial({ color: ctx.theme.button, toneMapped: false }));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = -1.12;
  group.add(ring);
  let tex: THREE.Texture;
  let aspect: number;
  let note: string | undefined;
  if (ctx.shots.length > 0) {
    ({ tex, aspect } = imageTexture(ctx, 0));
  } else if (ctx.logo) {
    const { canvas, ctx: c } = makeCanvas(1024, 1024);
    c.fillStyle = '#FFFFFF';
    c.fillRect(0, 0, 1024, 1024);
    drawFitted(c, ctx.logo, 140, 140, 744, 744, 'contain');
    tex = canvasTexture(canvas, ctx.stage.renderer);
    aspect = 1;
    note = 'S13 without a photo: the logo on a rotating card.';
  } else {
    tex = labelTexture(ctx, ctx.sb.project.name, 1024, 1024, { bg: ctx.theme.button, fg: ctx.theme.buttonText, weight: 800, radius: 60 });
    aspect = 1;
    note = 'S13 without a photo: the name on a rotating card.';
  }
  const h = aspect >= 1 ? 2.1 / aspect : 2.3, w = h * aspect;
  const card = new THREE.Group();
  const back = new THREE.Mesh(roundedSlab(w + 0.1, h + 0.1, 0.06, 0.08), new THREE.MeshStandardMaterial({ color: '#F4F4F2', roughness: 0.4 }));
  card.add(back);
  for (const side of [1, -1]) {
    const face = new THREE.Mesh(roundedPlane(w, h, 0.06), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    face.position.z = side * 0.032;
    if (side < 0) { face.rotation.y = Math.PI; }
    card.add(face);
  }
  card.position.y = -1.1 + h / 2 + 0.15;
  group.add(card);
  return {
    object: group,
    size: { w: 3.4, h: 3.2 },
    note,
    update(s) {
      // Turn back and forth (never showing a mirrored image for long).
      card.rotation.y = Math.sin(s.t * 0.6) * 0.55;
      pedestal.rotation.y = s.t * 0.3;
      card.position.y = -1.1 + h / 2 + 0.15 + (1 - ramp(s.enter, 0, 1, easeOutBack)) * 1.5;
    },
  };
}

export async function s14FlyThrough(ctx: SceneCtx): Promise<Scene> {
  if (ctx.shots.length === 0) {
    const scene = await logoReveal(ctx);
    return { ...scene, note: 'S14 without screenshots: S16 logo reveal with the title.' };
  }
  const group = new THREE.Group();
  const layers: { obj: THREE.Object3D; offset: number }[] = [];
  const n = Math.max(ctx.shots.length, 3);
  for (let i = 0; i < n; i++) {
    const { tex, aspect } = imageTexture(ctx, i % ctx.shots.length);
    // Fit inside a 3.4 × 2.4 box, keeping the screenshot's aspect (phone shots stay tall, not squashed).
    const h = Math.min(2.4, 3.4 / aspect), w = h * aspect;
    const p = panel(tex, w, h, 0.04, 0, '#000000');
    group.add(p);
    layers.push({ obj: p, offset: i });
  }
  return {
    object: group,
    size: { w: 3.8, h: 2.8 },
    floating: true,
    autoFit: false,
    update(s) {
      const speed = ctx.plan.framing.kind === 'image' ? 0 : 0.55;
      layers.forEach((l, i) => {
        const k = ((s.t * speed + l.offset) % n) / n; // 0 far → 1 near
        l.obj.position.set(Math.sin(i * 2.1) * 0.5 * (1 - k), Math.cos(i * 1.3) * 0.3 * (1 - k), -9 + k * 11);
        l.obj.rotation.set(0, Math.sin(i * 1.7) * 0.25 * (1 - k), Math.sin(i) * 0.06);
        const fade = Math.min(ramp(k, 0, 0.25), 1 - ramp(k, 0.82, 1));
        setOpacity(l.obj, fade * ramp(s.enter, 0, 0.6));
      });
    },
  };
}

function pageCanvas(ctx: SceneCtx, heading: string, sub?: string): HTMLCanvasElement {
  const { canvas, ctx: c } = makeCanvas(700, 900);
  c.fillStyle = '#FBF8F1';
  c.fillRect(0, 0, 700, 900);
  c.fillStyle = ctx.theme.button;
  c.fillRect(70, 110, 70, 8);
  const size = fitFont(c, heading, 800, FONT, 560, 64, 28, 4);
  c.font = `800 ${size}px ${FONT}`;
  c.fillStyle = '#1A1A1A';
  c.textBaseline = 'top';
  let y = 150;
  for (const l of wrapText(c, heading, 560).slice(0, 4)) { c.fillText(l, 70, y); y += size * 1.2; }
  if (sub) {
    c.font = `500 30px ${FONT}`;
    c.fillStyle = '#4A4A4A';
    y += 20;
    for (const l of wrapText(c, sub, 560).slice(0, 4)) { c.fillText(l, 70, y); y += 42; }
  }
  // Soft lines suggesting body text (blank, no invented words).
  c.fillStyle = 'rgba(0,0,0,0.07)';
  for (let ly = Math.max(y + 50, 520); ly < 820; ly += 38) {
    roundRect(c, 70, ly, 560 - ((ly * 7) % 160), 12, 6);
    c.fill();
  }
  return canvas;
}

export async function s15Book(ctx: SceneCtx): Promise<Scene> {
  const group = new THREE.Group();
  const pw = 1.55, ph = 2.0;
  const coverMat = new THREE.MeshStandardMaterial({ color: ctx.theme.primary, roughness: 0.6 });
  const leftCover = new THREE.Mesh(new THREE.BoxGeometry(pw + 0.06, ph + 0.08, 0.06), coverMat);
  leftCover.position.set(-pw / 2, 0, -0.06);
  group.add(leftCover);
  const rightCover = new THREE.Mesh(new THREE.BoxGeometry(pw + 0.06, ph + 0.08, 0.06), coverMat);
  rightCover.position.set(pw / 2, 0, -0.06);
  group.add(rightCover);
  const mkPage = (canvas: HTMLCanvasElement) => new THREE.MeshBasicMaterial({ map: canvasTexture(canvas, ctx.stage.renderer), side: THREE.FrontSide, toneMapped: false });
  const left = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), mkPage(pageCanvas(ctx, ctx.sb.project.name, ctx.sb.project.pitch)));
  left.position.set(-pw / 2, 0, 0);
  group.add(left);
  const feats = ctx.sb.content.features;
  const right = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), mkPage(pageCanvas(ctx, feats[0]?.text ?? '')));
  right.position.set(pw / 2, 0, 0);
  group.add(right);
  // A turning page: pivot on the spine, front shows the next feature.
  const pivot = new THREE.Group();
  const turnFront = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), mkPage(pageCanvas(ctx, feats[0]?.text ?? '')));
  turnFront.position.x = pw / 2;
  pivot.add(turnFront);
  const turnBack = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), mkPage(pageCanvas(ctx, ctx.sb.project.name, ctx.sb.project.pitch)));
  turnBack.position.x = pw / 2;
  turnBack.rotation.y = Math.PI;
  pivot.add(turnBack);
  pivot.position.z = 0.01;
  group.add(pivot);
  const pageMats = feats.map((f) => mkPage(pageCanvas(ctx, f.text)));
  let shown = -1;
  return {
    object: group,
    size: { w: 3.6, h: 2.4 },
    update(s) {
      const open = ramp(s.enter, 0.2, 1, easeOut);
      group.rotation.x = -0.35 + open * 0.1;
      group.rotation.y = Math.sin(s.t * 0.3) * 0.1;
      left.visible = open > 0.5;
      // Each new feature turns a page: right page shows the current feature.
      const f = s.feature;
      const current = pageMats[f];
      if (f !== shown && current) {
        right.material = current;
        turnFront.material = pageMats[s.prevFeature] ?? current;
        shown = f;
      }
      const turning = f !== s.prevFeature && s.featureAge < 0.9;
      pivot.visible = turning || open < 1;
      if (open < 1) pivot.rotation.y = -Math.PI * easeInOut(open);
      else if (turning) pivot.rotation.y = -Math.PI * easeInOut(s.featureAge / 0.9);
    },
  };
}

/** A chat bubble texture sized to its text. */
function bubble(ctx: SceneCtx, text: string, fromUser: boolean): { tex: THREE.CanvasTexture; w: number; h: number } {
  const maxW = 900, pad = 46, size = 46;
  const { ctx: m } = makeCanvas(4, 4);
  m.font = `500 ${size}px ${FONT}`;
  const lines = wrapText(m, text, maxW - pad * 2);
  const textW = Math.max(...lines.map((l) => m.measureText(l).width));
  const w = Math.min(maxW, textW + pad * 2), h = lines.length * size * 1.3 + pad * 1.4;
  const { canvas, ctx: c } = makeCanvas(w, h);
  c.fillStyle = fromUser ? ctx.theme.button : '#FFFFFF';
  roundRect(c, 0, 0, w, h, 40);
  c.fill();
  c.font = `500 ${size}px ${FONT}`;
  c.fillStyle = fromUser ? ctx.theme.buttonText : '#111418';
  c.textBaseline = 'top';
  lines.forEach((l, i) => c.fillText(l, pad, pad * 0.7 + i * size * 1.3));
  return { tex: canvasTexture(canvas, ctx.stage.renderer), w: w / 420, h: h / 420 };
}

export async function s12Chat(ctx: SceneCtx): Promise<Scene> {
  const msgs = ctx.sb.content.chat ?? ctx.sb.content.features.map((f) => ({ from: 'bot' as const, text: f.text }));
  const group = new THREE.Group();
  const bubbles = msgs.map((m) => {
    const b = bubble(ctx, m.text, m.from === 'user');
    const mesh = new THREE.Mesh(roundedPlane(b.w, b.h, 0.09), new THREE.MeshBasicMaterial({ map: b.tex, transparent: true, toneMapped: false }));
    const g = new THREE.Group();
    g.add(mesh);
    group.add(g);
    return { g, w: b.w, h: b.h, user: m.from === 'user' };
  });
  // Typing dots before each bot message.
  const dots = new THREE.Group();
  const dotBg = new THREE.Mesh(roundedPlane(0.62, 0.3, 0.15), new THREE.MeshBasicMaterial({ color: '#FFFFFF', transparent: true, toneMapped: false }));
  dots.add(dotBg);
  const dotMeshes = [0, 1, 2].map((i) => {
    const d = new THREE.Mesh(new THREE.CircleGeometry(0.04, 16), new THREE.MeshBasicMaterial({ color: '#8A94A3', toneMapped: false }));
    d.position.set(-0.14 + i * 0.14, 0, 0.01);
    dots.add(d);
    return d;
  });
  group.add(dots);
  const start = ctx.plan.beats.find((b) => b.name === 'reveal' || b.name === 'title' || b.name === 'wow')?.start ?? 0;
  const end = ctx.plan.beats.find((b) => b.name === 'cta')?.start ?? ctx.plan.duration;
  const every = Math.max(1.1, (end - start - 0.5) / Math.max(1, msgs.length));
  const W = 3.2, H = 3.0, DOTS_SLOT = 0.44;
  return {
    object: group,
    size: { w: W + 0.4, h: H + 0.2 },
    floating: true,
    autoFit: false,
    note: ctx.sb.content.chat ? undefined : 'S12 without a real conversation: the feature texts are shown as bubbles.',
    update(s) {
      const still = ctx.plan.framing.kind === 'image';
      const shownCount = still ? msgs.length : clamp(Math.floor((s.t - start) / every) + 1, 0, msgs.length);
      // Dots show while the next bot message is "typed"; they take the bottom slot (eased in).
      const next = msgs[shownCount];
      const phase = s.t - start - (shownCount - 1) * every; // seconds since the newest message appeared
      const typing = !still && shownCount > 0 && !!next && next.from === 'bot' && phase > every * 0.45;
      const dotsIn = typing ? easeOut(clamp((phase - every * 0.45) / 0.3)) : 0;
      setOpacity(dots, dotsIn);
      dots.position.set(-W / 2 + 0.31, -H / 2 + 0.15, 0);
      // Stack visible bubbles from the bottom up, above the dots. Each new bubble eases in its space
      // (from the dots' slot it replaces), so older bubbles glide up and fade out before the top edge.
      let y = -H / 2 + DOTS_SLOT * dotsIn;
      for (let i = msgs.length - 1; i >= 0; i--) {
        const b = bubbles[i]!;
        if (i >= shownCount) { b.g.visible = false; continue; }
        const age = still ? 9 : s.t - (start + i * every);
        const pop = easeOutBack(clamp(age / 0.45));
        const top = y + b.h;
        // The still image shows only whole, fully opaque bubbles (no half-faded text).
        const fade = still ? (top <= H / 2 ? 1 : 0) : 1 - ramp(top, H / 2 - 0.45, H / 2, (x) => clamp(x));
        b.g.scale.setScalar(Math.max(0.001, pop));
        b.g.position.set(b.user ? W / 2 - b.w / 2 : -W / 2 + b.w / 2, y + b.h / 2, 0);
        setOpacity(b.g, fade);
        const from = i > 0 && msgs[i]!.from === 'bot' ? DOTS_SLOT : 0;
        y += from + (b.h + 0.14 - from) * easeOut(clamp(age / 0.35));
      }
      dotMeshes.forEach((d, i) => { d.position.y = Math.sin(s.t * 8 - i * 0.8) * 0.03; });
      group.rotation.y = -0.12 + Math.sin(s.t * 0.35) * 0.08;
    },
  };
}
