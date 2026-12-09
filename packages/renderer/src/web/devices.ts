// Device models built from simple shapes in code, so no third-party model licences are needed.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export function roundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const x = -w / 2, y = -h / 2, rr = Math.min(r, w / 2, h / 2);
  s.moveTo(x + rr, y);
  s.lineTo(x + w - rr, y);
  s.quadraticCurveTo(x + w, y, x + w, y + rr);
  s.lineTo(x + w, y + h - rr);
  s.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  s.lineTo(x + rr, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - rr);
  s.lineTo(x, y + rr);
  s.quadraticCurveTo(x, y, x + rr, y);
  return s;
}

/** A flat rounded rectangle with UVs from 0 to 1 (so textures map onto it exactly). */
export function roundedPlane(w: number, h: number, r: number): THREE.ShapeGeometry {
  const g = new THREE.ShapeGeometry(roundedRectShape(w, h, r), 12);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = pos.getX(i) / w + 0.5;
    uv[i * 2 + 1] = pos.getY(i) / h + 0.5;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

/** A rounded slab, centred, with its front face at z = depth/2. */
export function roundedSlab(w: number, h: number, depth: number, r: number): THREE.ExtrudeGeometry {
  const bevel = Math.min(0.03, depth / 3);
  const g = new THREE.ExtrudeGeometry(roundedRectShape(w - bevel * 2, h - bevel * 2, Math.max(0.001, r - bevel)), {
    depth: depth - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 4, curveSegments: 16,
  });
  g.translate(0, 0, -(depth - bevel * 2) / 2);
  return g;
}

export interface Materials {
  body: THREE.MeshStandardMaterial;
  dark: THREE.MeshStandardMaterial;
  glass: THREE.MeshPhysicalMaterial;
}

export function deviceMaterials(tint = '#C9D2DC'): Materials {
  return {
    body: new THREE.MeshStandardMaterial({ color: tint, metalness: 0.65, roughness: 0.38 }),
    dark: new THREE.MeshStandardMaterial({ color: '#111418', metalness: 0.3, roughness: 0.55 }),
    glass: new THREE.MeshPhysicalMaterial({ color: '#000000', metalness: 0, roughness: 0.05, transparent: true, opacity: 0.18, clearcoat: 1 }),
  };
}

export function screenMaterial(map: THREE.Texture): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ map, toneMapped: false });
}

export interface Device {
  group: THREE.Group;
  screen: THREE.Mesh;
  /** Screen size in world units (canvas textures should use the same aspect). */
  screenW: number;
  screenH: number;
  /** Laptops: the lid pivot (rotate x to open). */
  lid?: THREE.Group;
}

export function laptop(tex: THREE.Texture, m = deviceMaterials()): Device {
  const group = new THREE.Group();
  const base = new THREE.Mesh(new RoundedBoxGeometry(3.3, 0.12, 2.25, 4, 0.05), m.body);
  group.add(base);
  const deck = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 1.2), m.dark);
  deck.rotation.x = -Math.PI / 2;
  deck.position.set(0, 0.062, -0.28);
  group.add(deck);
  const pad = new THREE.Mesh(roundedPlane(1.0, 0.62, 0.06), new THREE.MeshStandardMaterial({ color: '#AEB7C2', metalness: 0.5, roughness: 0.5 }));
  pad.rotation.x = -Math.PI / 2;
  pad.position.set(0, 0.062, 0.68);
  group.add(pad);
  const lid = new THREE.Group();
  lid.position.set(0, 0.06, -1.1);
  const shell = new THREE.Mesh(roundedSlab(3.3, 2.12, 0.07, 0.1), m.body);
  shell.position.set(0, 1.06, 0);
  lid.add(shell);
  const bezel = new THREE.Mesh(roundedPlane(3.18, 2.0, 0.07), m.dark);
  bezel.position.set(0, 1.06, 0.036);
  lid.add(bezel);
  const screenW = 3.02, screenH = 1.8875; // 16:10
  const screen = new THREE.Mesh(roundedPlane(screenW, screenH, 0.02), screenMaterial(tex));
  screen.position.set(0, 1.08, 0.038);
  lid.add(screen);
  group.add(lid);
  return { group, screen, screenW, screenH, lid };
}

export function phone(tex: THREE.Texture, m = deviceMaterials('#1B1F24')): Device {
  const group = new THREE.Group();
  const body = new THREE.Mesh(roundedSlab(1.0, 2.08, 0.1, 0.16), m.body);
  group.add(body);
  const screenW = 0.92, screenH = 1.993; // about 9:19.5
  const screen = new THREE.Mesh(roundedPlane(screenW, screenH, 0.12), screenMaterial(tex));
  screen.position.z = 0.051;
  group.add(screen);
  const island = new THREE.Mesh(roundedPlane(0.26, 0.07, 0.035), new THREE.MeshBasicMaterial({ color: '#000000' }));
  island.position.set(0, 0.92, 0.052);
  group.add(island);
  return { group, screen, screenW, screenH };
}

export function monitor(tex: THREE.Texture, m = deviceMaterials('#2A2F36')): Device {
  const group = new THREE.Group();
  const panel = new THREE.Mesh(roundedSlab(3.5, 2.08, 0.08, 0.06), m.body);
  panel.position.y = 0.55;
  group.add(panel);
  const screenW = 3.38, screenH = 1.90125; // 16:9
  const screen = new THREE.Mesh(roundedPlane(screenW, screenH, 0.02), screenMaterial(tex));
  screen.position.set(0, 0.58, 0.041);
  group.add(screen);
  const neck = new THREE.Mesh(new RoundedBoxGeometry(0.3, 0.9, 0.12, 2, 0.04), m.body);
  neck.position.set(0, -0.75, -0.08);
  group.add(neck);
  const foot = new THREE.Mesh(new RoundedBoxGeometry(1.2, 0.06, 0.7, 2, 0.03), m.body);
  foot.position.set(0, -1.2, 0);
  group.add(foot);
  return { group, screen, screenW, screenH };
}

export function watch(tex: THREE.Texture, m = deviceMaterials('#2B2F35')): Device {
  const group = new THREE.Group();
  const body = new THREE.Mesh(roundedSlab(1.0, 1.18, 0.3, 0.28), m.body);
  group.add(body);
  const screenW = 0.84, screenH = 1.0;
  const screen = new THREE.Mesh(roundedPlane(screenW, screenH, 0.2), screenMaterial(tex));
  screen.position.z = 0.152;
  group.add(screen);
  const bandMat = new THREE.MeshStandardMaterial({ color: '#3A3F47', roughness: 0.8 });
  for (const dir of [1, -1]) {
    const band = new THREE.Mesh(new RoundedBoxGeometry(0.8, 0.9, 0.08, 3, 0.03), bandMat);
    band.position.set(0, dir * 0.95, -0.06);
    group.add(band);
  }
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.08, 24), m.body);
  crown.rotation.z = Math.PI / 2;
  crown.position.set(0.53, 0.2, 0);
  group.add(crown);
  return { group, screen, screenW, screenH };
}

export function tv(tex: THREE.Texture, m = deviceMaterials('#17191C')): Device {
  const group = new THREE.Group();
  const panel = new THREE.Mesh(roundedSlab(3.8, 2.2, 0.06, 0.03), m.body);
  group.add(panel);
  const screenW = 3.72, screenH = 2.0925;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(screenW, screenH), screenMaterial(tex));
  screen.position.z = 0.031;
  group.add(screen);
  for (const x of [-1.4, 1.4]) {
    const foot = new THREE.Mesh(new RoundedBoxGeometry(0.08, 0.3, 0.5, 2, 0.02), m.body);
    foot.position.set(x, -1.2, 0);
    group.add(foot);
  }
  return { group, screen, screenW, screenH };
}

/** A car dashboard display: a wide floating screen with a curved hood. */
export function carDisplay(tex: THREE.Texture, m = deviceMaterials('#1A1D21')): Device {
  const group = new THREE.Group();
  const panel = new THREE.Mesh(roundedSlab(3.6, 1.6, 0.12, 0.12), m.body);
  group.add(panel);
  const screenW = 3.4, screenH = 1.4;
  const screen = new THREE.Mesh(roundedPlane(screenW, screenH, 0.08), screenMaterial(tex));
  screen.position.z = 0.061;
  group.add(screen);
  const dash = new THREE.Mesh(new RoundedBoxGeometry(4.4, 0.35, 1.2, 3, 0.12), new THREE.MeshStandardMaterial({ color: '#0E1013', roughness: 0.7 }));
  dash.position.set(0, -1.0, -0.2);
  group.add(dash);
  return { group, screen, screenW, screenH };
}

const WINDOW_BAR_H = 0.22;

/** The screen size of appWindow(w, h), so canvas textures can match its aspect (no stretching). */
export function windowScreenSize(w: number, h: number): { w: number; h: number } {
  return { w: w - 0.08, h: h - WINDOW_BAR_H - 0.08 };
}

/** A floating app window with a title bar (terminal, editor, browser, host app). */
export function appWindow(tex: THREE.Texture, w: number, h: number, bar: string, frame: string): Device {
  const group = new THREE.Group();
  const panel = new THREE.Mesh(roundedSlab(w, h, 0.06, 0.08), new THREE.MeshStandardMaterial({ color: frame, metalness: 0.1, roughness: 0.6 }));
  group.add(panel);
  const barH = WINDOW_BAR_H;
  const barMesh = new THREE.Mesh(roundedPlane(w - 0.04, barH, 0.06), new THREE.MeshBasicMaterial({ color: bar, toneMapped: false }));
  barMesh.position.set(0, h / 2 - barH / 2 - 0.02, 0.031);
  group.add(barMesh);
  ['#FF5F57', '#FEBC2E', '#28C840'].forEach((c, i) => {
    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.045, 24), new THREE.MeshBasicMaterial({ color: c, toneMapped: false }));
    dot.position.set(-w / 2 + 0.16 + i * 0.14, h / 2 - barH / 2 - 0.02, 0.032);
    group.add(dot);
  });
  const { w: screenW, h: screenH } = windowScreenSize(w, h);
  const screen = new THREE.Mesh(roundedPlane(screenW, screenH, 0.05), screenMaterial(tex));
  screen.position.set(0, -barH / 2 + 0.01, 0.031);
  group.add(screen);
  return { group, screen, screenW, screenH };
}

/** A textured card panel (feature cards, gallery frames, bubbles). */
export function panel(tex: THREE.Texture, w: number, h: number, r = 0.08, depth = 0.04, frame = '#FFFFFF'): THREE.Group {
  const g = new THREE.Group();
  if (depth > 0) {
    const back = new THREE.Mesh(roundedSlab(w, h, depth, r), new THREE.MeshStandardMaterial({ color: frame, roughness: 0.5 }));
    g.add(back);
  }
  const face = new THREE.Mesh(roundedPlane(w, h, r), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, transparent: true }));
  face.position.z = depth / 2 + 0.002;
  g.add(face);
  return g;
}
