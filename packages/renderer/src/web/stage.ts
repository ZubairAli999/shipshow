// The 3D stage: renderer, camera, lights, and where the hero object sits in each framing.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { Framing, Theme } from '@shipshow/shared';
import { makeCanvas } from './textures.js';

export interface Rect { x: number; y: number; w: number; h: number }
export interface Layout { title: Rect; hero: Rect; cards: Rect; center: Rect }

/** Screen areas per framing. Reels keep text and the object inside the safe zones (docs/OUTPUTS.md §3). */
export function layoutFor(f: Framing, variant?: 'cover'): Layout {
  const W = f.width, H = f.height;
  // The carousel cover: the image composition with wider margins and the bottom left for the page footer.
  if (f.kind === 'image' && variant === 'cover') {
    return { title: { x: 80, y: 96, w: 920, h: 290 }, hero: { x: 80, y: 410, w: 920, h: 700 }, cards: { x: 80, y: 1150, w: 920, h: 120 }, center: { x: 80, y: 80, w: 920, h: H - 160 } };
  }
  if (f.kind === 'reel') {
    const x = f.safe.left, w = W - f.safe.left - f.safe.right;
    return { title: { x, y: 290, w, h: 330 }, hero: { x, y: 640, w, h: 690 }, cards: { x, y: 1345, w, h: H - f.safe.bottom - 1345 }, center: { x, y: f.safe.top, w, h: H - f.safe.top - f.safe.bottom } };
  }
  if (f.kind === 'image') {
    return { title: { x: 60, y: 80, w: 960, h: 290 }, hero: { x: 60, y: 385, w: 960, h: 720 }, cards: { x: 60, y: 1125, w: 960, h: 175 }, center: { x: 60, y: 60, w: 960, h: H - 120 } };
  }
  if (H === W) {
    return { title: { x: 50, y: 55, w: 980, h: 190 }, hero: { x: 50, y: 250, w: 980, h: 555 }, cards: { x: 50, y: 815, w: 980, h: 210 }, center: { x: 50, y: 50, w: 980, h: 980 } };
  }
  return { title: { x: 60, y: 70, w: 960, h: 230 }, hero: { x: 60, y: 310, w: 960, h: 705 }, cards: { x: 60, y: 1030, w: 960, h: 250 }, center: { x: 60, y: 60, w: 960, h: 1230 } };
}

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  /** Positioned and scaled into the hero area. Scenes add their objects to `motion`. */
  readonly anchor = new THREE.Group();
  /** Entrance, idle sway and exit are applied here. */
  readonly motion = new THREE.Group();
  readonly shadow: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  readonly layout: Layout;
  readonly keyLight: THREE.DirectionalLight;
  readonly rimLight: THREE.DirectionalLight;
  private readonly fov = 28;
  private readonly distance = 14;

  constructor(canvas: HTMLCanvasElement, readonly framing: Framing, theme: Theme, variant?: 'cover') {
    const { width: W, height: H } = framing;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(W, H, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setClearColor(0x000000, 0);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.55;

    this.camera = new THREE.PerspectiveCamera(this.fov, W / H, 0.1, 200);
    this.camera.position.set(0, 0, this.distance);
    this.camera.lookAt(0, 0, 0);

    this.scene.add(new THREE.HemisphereLight('#DCEBFF', '#1A2230', 0.9));
    this.keyLight = new THREE.DirectionalLight('#FFF3E2', 2.0);
    this.keyLight.position.set(4, 6, 8);
    this.scene.add(this.keyLight);
    this.rimLight = new THREE.DirectionalLight(new THREE.Color(theme.accent), 1.6);
    this.rimLight.position.set(-6, 3, -4);
    this.scene.add(this.rimLight);

    this.layout = layoutFor(framing, variant);
    this.anchor.add(this.motion);
    this.scene.add(this.anchor);

    const { canvas: sc, ctx } = makeCanvas(256, 256);
    const grad = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
    grad.addColorStop(0, 'rgba(0,0,0,0.55)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
    const shadowTex = new THREE.CanvasTexture(sc);
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
    this.shadow.rotation.x = -Math.PI / 2;
    this.anchor.add(this.shadow);
  }

  /** World size visible at z = 0. */
  get view(): { w: number; h: number } {
    const h = 2 * this.distance * Math.tan(THREE.MathUtils.degToRad(this.fov / 2));
    return { w: h * this.camera.aspect, h };
  }

  /** Fit a hero of world size (w × h) into a screen rect. Returns the scale used. */
  place(rect: Rect, w: number, h: number, fill = 0.9): number {
    const { width: W, height: H } = this.framing;
    const v = this.view;
    const cx = ((rect.x + rect.w / 2) / W - 0.5) * v.w;
    const cy = (0.5 - (rect.y + rect.h / 2) / H) * v.h;
    const s = Math.min((rect.w / W) * v.w / w, (rect.h / H) * v.h / h) * fill;
    this.anchor.position.set(cx, cy, 0);
    this.anchor.scale.setScalar(s);
    this.shadow.position.set(0, -h / 2 - 0.05, 0.4);
    this.shadow.scale.set(w * 1.1, w * 0.45, 1);
    return s;
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }
}
