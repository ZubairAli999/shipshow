// Page runtime. The Node renderer calls window.shipshow.load(payload), then seek(t) for every frame.
// Every frame is a pure function of t, so frames can be rendered in any order and in parallel pages.
import * as THREE from 'three';
import { beatAt, planComposition, resolveTheme, type CompositionId, type CompositionPlan, type Storyboard } from '@shipshow/shared';
import { easeOut, ramp } from './anim.js';
import { Overlay } from './overlay.js';
import { SCENE_BUILDERS } from './scenes/index.js';
import type { Scene, SceneCtx, SceneState } from './scenes/common.js';
import { Stage } from './stage.js';
import { type LoadedImage, loadImage } from './textures.js';

export interface Payload {
  storyboard: Storyboard;
  composition: CompositionId;
  /** URLs served by the local renderer server, in ctx.shots order. */
  shots: string[];
  logo?: string;
  /** "cover": the image composition as the carousel's first slide (no feature chips; room for the footer). */
  variant?: 'cover';
  /** Walkthrough with voiceover: the spoken length of each line (decides the beat lengths). */
  voice?: number[];
}

export interface LoadResult { notes: string[]; duration: number; width: number; height: number; gpu: string }

interface Runtime {
  plan: CompositionPlan;
  stage: Stage;
  scene: Scene;
  overlay: Overlay;
}

let rt: Runtime | undefined;

async function loadFonts(): Promise<void> {
  const faces = ['400 40px Inter', '500 40px Inter', '600 40px Inter', '700 40px Inter', '800 40px Inter', '500 40px "JetBrains Mono"', '700 40px "JetBrains Mono"'];
  await Promise.all(faces.map((f) => document.fonts.load(f)));
  await document.fonts.ready;
}

function gpuName(stage: Stage): string {
  const gl = stage.renderer.getContext();
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : 'unknown';
}

async function load(p: Payload): Promise<LoadResult> {
  await loadFonts();
  const sb = p.storyboard;
  const plan = planComposition(sb, p.composition, p.voice);
  const theme = resolveTheme(sb);
  const { width: W, height: H } = plan.framing;
  document.documentElement.style.width = document.body.style.width = `${W}px`;
  document.documentElement.style.height = document.body.style.height = `${H}px`;
  const host = document.getElementById('app')!;
  const canvas = document.getElementById('gl') as HTMLCanvasElement;
  canvas.width = W;
  canvas.height = H;
  const stage = new Stage(canvas, plan.framing, theme, p.variant);

  const shots: LoadedImage[] = await Promise.all(p.shots.map(loadImage));
  const logo = p.logo ? await loadImage(p.logo) : undefined;
  const ctx: SceneCtx = { stage, sb, plan, theme, shots, ...(logo ? { logo } : {}) };
  const scene = await SCENE_BUILDERS[sb.scene](ctx);
  // Measure the object in its hero pose and centre it, so every scene fits its screen area.
  const centering = new THREE.Group();
  centering.add(scene.object);
  stage.motion.add(centering);
  let { w, h } = scene.size;
  if (scene.autoFit !== false) {
    scene.update({ ...state(plan, plan.heroTime), enter: 1 });
    const box = new THREE.Box3().setFromObject(scene.object);
    if (!box.isEmpty()) {
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      centering.position.set(-center.x, -center.y, -center.z);
      w = size.x * 1.04;
      h = size.y * 1.06;
    }
  }
  stage.place(stage.layout.hero, w, h, 0.92);
  stage.shadow.visible = !scene.floating;

  const overlay = new Overlay(host, sb, plan, theme, stage.layout, p.logo, p.variant === 'cover');
  rt = { plan, stage, scene, overlay };
  await stage.renderer.compileAsync(stage.scene, stage.camera);
  seek(plan.heroTime);
  seek(0);
  return { notes: scene.note ? [scene.note] : [], duration: plan.duration, width: W, height: H, gpu: gpuName(stage) };
}

function state(plan: CompositionPlan, t: number): SceneState {
  const beat = beatAt(plan, t);
  let enter = 1;
  if (plan.framing.kind !== 'image') {
    const hook = plan.beats.find((b) => b.name === 'hook');
    const start = hook ? hook.end - 0.15 : 0.15;
    enter = ramp(t, start, start + 1.6, (x) => x);
  }
  const slots = plan.features;
  let idx = 0;
  for (let i = 0; i < slots.length; i++) if (t >= slots[i]!.start) idx = i;
  const slot = slots[idx];
  const started = slot ? t >= slot.start : false;
  return {
    t,
    beat,
    enter,
    feature: slot?.index ?? 0,
    prevFeature: idx > 0 ? (slots[idx - 1]?.index ?? 0) : (slot?.index ?? 0),
    featureAge: started && slot ? t - slot.start : 99,
    featureProgress: slot && started ? Math.min(1, (t - slot.start) / (slot.end - slot.start)) : 0,
    inCta: beat.name === 'cta',
  };
}

function seek(t: number): void {
  if (!rt) throw new Error('load() first');
  const { plan, stage, scene, overlay } = rt;
  const tt = plan.framing.kind === 'image' ? plan.heroTime : t;
  const s = state(plan, tt);
  const e = easeOut(s.enter);
  const exit = plan.loops ? ramp(tt, plan.duration - 0.8, plan.duration - 0.1) : 0;
  const m = stage.motion;
  m.visible = s.enter > 0 && exit < 1;
  m.scale.setScalar(Math.max(0.001, (0.8 + 0.2 * e) * (1 - exit)));
  m.position.y = -(1 - e) * 0.9;
  m.rotation.y = (1 - e) * -0.5;
  stage.shadow.material.opacity = e * (1 - exit);
  scene.update(s);
  overlay.update(tt);
  stage.render();
}

declare global {
  interface Window { shipshow: { load: typeof load; seek: typeof seek } }
}
window.shipshow = { load, seek };
