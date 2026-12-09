// Scenes with a device showing real screenshots: S1 laptop, S2 phones, S3 monitor, S4 watch/TV/car, S11 plugin.
import * as THREE from 'three';
import { easeOut, easeOutBack, ramp } from '../anim.js';
import { appWindow, carDisplay, laptop, monitor, panel, phone, roundedRectShape, roundedSlab, tv, watch, windowScreenSize, type Device } from '../devices.js';
import { canvasTexture, makeCanvas, roundRect } from '../textures.js';
import { type Scene, type SceneCtx, ScreenPlayer, SummaryScreen, featureTexture, setOpacity, shotFor } from './common.js';
import { logoReveal } from './logo.js';

const SCREEN_BG = '#0D1117';

/** A screen that shows screenshots, or the summary fallback when there are none. */
async function screenSource(ctx: SceneCtx, w: number, h: number): Promise<{ texture: THREE.Texture; update: (s: Parameters<Scene['update']>[0]) => void; fallback: boolean }> {
  if (ctx.shots.length > 0) {
    const p = new ScreenPlayer(ctx.shots, w, h, SCREEN_BG, ctx.stage.renderer);
    p.draw(0, 0, 1, 0);
    return { texture: p.texture, update: (s) => p.update(ctx, s), fallback: false };
  }
  const sum = await SummaryScreen.create(ctx, w, h);
  return { texture: sum.texture, update: (s) => sum.draw(s.beat.name === 'features' || s.beat.name === 'wow' ? s.feature : -1), fallback: true };
}

export async function s1Laptop(ctx: SceneCtx): Promise<Scene> {
  const src = await screenSource(ctx, 1600, 1000);
  const dev = laptop(src.texture);
  dev.group.rotation.x = 0.32;
  dev.group.position.y = -0.55;
  return {
    object: dev.group,
    size: { w: 3.5, h: 2.7 },
    note: src.fallback ? 'S1 without screenshots: the screen shows the name, pitch and features (no fake UI).' : undefined,
    update(s) {
      const open = ramp(s.enter, 0.25, 1, easeOut);
      if (dev.lid) dev.lid.rotation.x = -Math.PI / 2 * (1 - open) - 0.12 * open;
      src.update(s);
    },
  };
}

export async function s3Monitor(ctx: SceneCtx): Promise<Scene> {
  const src = await screenSource(ctx, 1600, 900);
  const dev = monitor(src.texture);
  const win = dev.screen;
  return {
    object: dev.group,
    size: { w: 3.6, h: 2.6 },
    note: src.fallback ? 'S3 without screenshots: the screen shows the name, pitch and features (no fake UI).' : undefined,
    update(s) {
      const k = ramp(s.enter, 0.35, 1, easeOutBack);
      win.scale.set(Math.max(0.01, k), Math.max(0.01, k), 1);
      src.update(s);
    },
  };
}

export async function s2Phones(ctx: SceneCtx): Promise<Scene> {
  if (ctx.shots.length === 0) {
    const scene = await logoReveal(ctx);
    return { ...scene, note: 'S2 without screenshots: S16 logo reveal with feature cards.' };
  }
  const count = Math.min(3, ctx.shots.length);
  const group = new THREE.Group();
  const center = new ScreenPlayer(ctx.shots, 720, 1560, SCREEN_BG, ctx.stage.renderer);
  center.draw(0, 0, 1, 0);
  const main = phone(center.texture);
  group.add(main.group);
  const sides: { dev: Device; player: ScreenPlayer; dir: number }[] = [];
  for (let i = 1; i < count; i++) {
    const player = new ScreenPlayer(ctx.shots, 720, 1560, SCREEN_BG, ctx.stage.renderer);
    const dir = i === 1 ? -1 : 1;
    const dev = phone(player.texture);
    dev.group.position.set(dir * 1.05, -0.1, -0.6);
    dev.group.rotation.y = dir * 0.45;
    dev.group.scale.setScalar(0.88);
    group.add(dev.group);
    sides.push({ dev, player, dir });
  }
  return {
    object: group,
    size: { w: count > 1 ? 3.1 : 1.3, h: 2.25 },
    update(s) {
      center.update(ctx, s);
      main.group.rotation.y = Math.sin(s.t * 0.5) * 0.12;
      sides.forEach(({ dev, player, dir }, k) => {
        const spread = ramp(s.enter, 0.3, 1, easeOutBack);
        dev.group.position.x = dir * 1.05 * spread;
        dev.group.rotation.y = dir * (0.45 + Math.sin(s.t * 0.4 + k) * 0.05);
        const n = ctx.sb.content.features.length;
        const neighbour = (s.feature + (dir < 0 ? n - 1 : 1)) % n;
        const shot = Math.max(0, shotFor(ctx, neighbour));
        player.draw(shot, shot, 1, 0);
      });
    },
  };
}

export async function s4Device(ctx: SceneCtx): Promise<Scene> {
  if (ctx.shots.length === 0) {
    const scene = await logoReveal(ctx);
    return { ...scene, note: 'S4 without a screenshot: S16 logo reveal.' };
  }
  const type = ctx.sb.labels.type;
  const kind = type === '13' ? 'watch' : type === '15' ? 'car' : 'tv';
  const dims = kind === 'watch' ? [600, 714] : kind === 'car' ? [1700, 700] : [1600, 900];
  const player = new ScreenPlayer(ctx.shots, dims[0]!, dims[1]!, SCREEN_BG, ctx.stage.renderer);
  player.draw(0, 0, 1, 0);
  const dev = kind === 'watch' ? watch(player.texture) : kind === 'car' ? carDisplay(player.texture) : tv(player.texture);
  const size = kind === 'watch' ? { w: 1.4, h: 2.9 } : kind === 'car' ? { w: 4.6, h: 2.6 } : { w: 4.0, h: 2.8 };
  return {
    object: dev.group,
    size,
    floating: kind === 'watch',
    update(s) {
      player.update(ctx, s);
      dev.group.rotation.y = Math.sin(s.t * 0.4) * (kind === 'watch' ? 0.35 : 0.12);
    },
  };
}

const HOSTS: Record<string, { title: string; bar: string; body: string }> = {
  '21': { title: 'Browser', bar: '#E8EAED', body: '#F6F7F9' },
  '22': { title: 'Code editor', bar: '#2B2D31', body: '#1E1F22' },
  '23': { title: 'AI agent', bar: '#2B2D31', body: '#1E1F22' },
  '24': { title: 'AI agent', bar: '#2B2D31', body: '#1E1F22' },
  '25': { title: 'App', bar: '#E8EAED', body: '#F6F7F9' },
};

/** A soft drop shadow (blurred rounded rectangle) to lift a panel off the window behind it. */
function softShadow(ctx: SceneCtx, w: number, h: number, alpha: number): THREE.Mesh {
  const px = 200, blur = 36;
  const { canvas, ctx: c } = makeCanvas(w * px + blur * 4, h * px + blur * 4);
  c.filter = `blur(${blur}px)`;
  c.fillStyle = `rgba(0,0,0,${alpha})`;
  roundRect(c, blur * 2, blur * 2, w * px, h * px, 0.1 * px);
  c.fill();
  return new THREE.Mesh(new THREE.PlaneGeometry(canvas.width / px, canvas.height / px), new THREE.MeshBasicMaterial({ map: canvasTexture(canvas, ctx.stage.renderer), transparent: true, depthWrite: false, toneMapped: false }));
}

/** A flat rounded outline ring (for card borders and the active-card highlight). */
function outline(w: number, h: number, r: number, width: number, color: string): THREE.Mesh {
  const shape = roundedRectShape(w + width * 2, h + width * 2, r + width);
  shape.holes.push(new THREE.Path(roundedRectShape(w, h, r).getPoints(12).reverse()));
  return new THREE.Mesh(new THREE.ShapeGeometry(shape, 12), new THREE.MeshBasicMaterial({ color, transparent: true, toneMapped: false }));
}

export async function s11Plugin(ctx: SceneCtx): Promise<Scene> {
  const host = HOSTS[ctx.sb.labels.type] ?? { title: 'App', bar: '#E8EAED', body: '#F6F7F9' };
  const light = host.body === '#F6F7F9';
  // The host window is an empty outline: no invented interface. The canvas matches the window's screen aspect.
  const scr = windowScreenSize(3.8, 2.5);
  const cw = Math.round(1000 * scr.w / scr.h);
  const { canvas, ctx: c } = makeCanvas(cw, 1000);
  c.fillStyle = host.body;
  c.fillRect(0, 0, cw, 1000);
  c.fillStyle = light ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.04)';
  roundRect(c, 60, 60, cw - 120, 880, 30);
  c.fill();
  const hostWin = appWindow(canvasTexture(canvas, ctx.stage.renderer), 3.8, 2.5, host.bar, host.bar);
  const group = new THREE.Group();
  group.add(hostWin.group);

  let panelObj: THREE.Object3D;
  let update: (s: Parameters<Scene['update']>[0]) => void = () => undefined;
  const fallback = ctx.shots.length === 0;
  if (!fallback) {
    const player = new ScreenPlayer(ctx.shots, 800, 1100, SCREEN_BG, ctx.stage.renderer);
    player.draw(0, 0, 1, 0);
    const g = new THREE.Group();
    const shadow = softShadow(ctx, 1.6, 2.2, light ? 0.35 : 0.6);
    shadow.position.set(0.05, -0.08, -0.12);
    g.add(shadow, panel(player.texture, 1.6, 2.2, 0.08, 0.05, '#FFFFFF'));
    panelObj = g;
    update = (s) => player.update(ctx, s);
  } else {
    // The plugin panel: a raised tray holding the feature cards. Every card stays fully opaque (text
    // contrast holds on any host); the current one is lifted, enlarged and outlined in the accent colour.
    const g = new THREE.Group();
    const n = ctx.sb.content.features.length;
    const cardW = 1.5, cardH = 0.37;
    const spacing = n > 1 ? Math.min(0.5, 1.8 / (n - 1)) : 0;
    const trayW = cardW + 0.26, trayH = (n - 1) * spacing + cardH + 0.3;
    const shadow = softShadow(ctx, trayW, trayH, light ? 0.35 : 0.6);
    shadow.position.set(0.05, -0.08, -0.14);
    g.add(shadow);
    const tray = new THREE.Mesh(roundedSlab(trayW, trayH, 0.06, 0.12), new THREE.MeshStandardMaterial({ color: light ? '#DCE1E8' : '#2E3238', roughness: 0.6 }));
    tray.position.z = -0.06;
    g.add(tray);
    const cards = await Promise.all(ctx.sb.content.features.map((_, i) => featureTexture(ctx, i, 900, 222)));
    const items = cards.map((tex, i) => {
      const card = new THREE.Group();
      card.add(outline(cardW, cardH, 0.08, 0.012, light ? '#B8C0CC' : '#4A5059'));
      const ring = outline(cardW, cardH, 0.08, 0.035, ctx.theme.button);
      ring.position.z = 0.004;
      card.add(ring);
      const face = panel(tex, cardW, cardH, 0.08, 0);
      face.position.z = 0.008;
      card.add(face);
      const home = ((n - 1) * spacing) / 2 - i * spacing;
      card.position.y = home;
      g.add(card);
      return { card, ring };
    });
    panelObj = g;
    const still = ctx.plan.framing.kind === 'image';
    update = (s) => items.forEach(({ card, ring }, i) => {
      // 0 → 1 for the card coming in, 1 → 0 for the one going out (eased, no flashing).
      const k = easeOut(Math.min(1, s.featureAge / 0.45));
      const a = still ? 0 : i === s.feature ? k : i === s.prevFeature && s.prevFeature !== s.feature ? 1 - k : 0;
      card.scale.setScalar(still ? 1 : 0.97 + 0.08 * a);
      card.position.z = 0.12 * a;
      setOpacity(ring, a);
    });
  }
  panelObj.position.set(1.05, -0.08, 0.25);
  group.add(panelObj);
  return {
    object: group,
    size: { w: 4.0, h: 2.7 },
    note: fallback ? 'S11 without a screenshot: empty host window with the feature cards in the panel.' : undefined,
    update(s) {
      const slide = ramp(s.enter, 0.35, 1, easeOutBack);
      panelObj.position.x = 1.05 + (1 - slide) * 3.2;
      group.rotation.y = -0.12 + Math.sin(s.t * 0.35) * 0.06;
      update(s);
    },
  };
}
