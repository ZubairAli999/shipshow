// S7 flow, S8 architecture blocks, S9 charts.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { easeOutBack, hashString, ramp, seeded } from '../anim.js';
import { panel } from '../devices.js';
import { type Scene, type SceneCtx, labelTexture } from './common.js';

function arrow(from: THREE.Vector3, to: THREE.Vector3, color: string, gap: number): THREE.Group {
  const g = new THREE.Group();
  const dir = new THREE.Vector3().subVectors(to, from);
  const len = Math.max(0.01, dir.length() - gap * 2);
  const mat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.35, roughness: 0.4 });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, len - 0.14, 12), mat);
  shaft.position.y = -0.07;
  g.add(shaft);
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.16, 16), mat);
  head.position.y = len / 2 - 0.08;
  g.add(head);
  g.position.copy(from).addScaledVector(dir.clone().normalize(), gap + len / 2);
  g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  return g;
}

export async function s7Flow(ctx: SceneCtx): Promise<Scene> {
  const steps = ctx.sb.content.flow ?? ctx.sb.content.features.map((f) => f.text);
  const n = steps.length;
  const rows = n <= 3 ? 1 : 2;
  const cols = rows === 1 ? n : Math.ceil(n / 2);
  const bw = 1.55, bh = 0.78, gx = 2.15, gy = 1.45;
  const positions = steps.map((_, i) => {
    const row = Math.floor(i / cols);
    const colInRow = i % cols;
    const col = row % 2 === 0 ? colInRow : cols - 1 - colInRow; // snake order
    return new THREE.Vector3((col - (cols - 1) / 2) * gx, ((rows - 1) / 2 - row) * gy, 0);
  });
  const group = new THREE.Group();
  const boxes = steps.map((text, i) => {
    const p = panel(labelTexture(ctx, text, 620, 312, { bg: '#FFFFFF', fg: ctx.theme.cardText, radius: 40 }), bw, bh, 0.12, 0.12, ctx.theme.button);
    p.position.copy(positions[i]!);
    group.add(p);
    return p;
  });
  const arrows: THREE.Group[] = [];
  const particles: { mesh: THREE.Mesh; from: THREE.Vector3; to: THREE.Vector3; phase: number }[] = [];
  const pMat = new THREE.MeshBasicMaterial({ color: ctx.theme.button, toneMapped: false });
  for (let i = 0; i < n - 1; i++) {
    const a = positions[i]!, b = positions[i + 1]!;
    const gap = a.y === b.y ? bw / 2 + 0.05 : bh / 2 + 0.05;
    const ar = arrow(a, b, ctx.theme.button, gap);
    group.add(ar);
    arrows.push(ar);
    for (let k = 0; k < 3; k++) {
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 12), pMat);
      group.add(mesh);
      const dir = new THREE.Vector3().subVectors(b, a).normalize();
      particles.push({ mesh, from: a.clone().addScaledVector(dir, gap), to: b.clone().addScaledVector(dir, -gap), phase: k / 3 });
    }
  }
  return {
    object: group,
    size: { w: (cols - 1) * gx + bw + 0.3, h: (rows - 1) * gy + bh + 0.6 },
    floating: true,
    note: ctx.sb.content.flow ? undefined : 'S7 without flow steps: the feature texts are the boxes.',
    update(s) {
      boxes.forEach((b, i) => {
        const k = ramp(s.enter, i * 0.12, i * 0.12 + 0.5, easeOutBack);
        b.scale.setScalar(Math.max(0.001, k));
        const active = Math.floor(s.t / 1.2) % n === i && s.enter >= 1;
        b.position.z = active ? 0.18 : 0;
      });
      arrows.forEach((a, i) => { a.scale.setScalar(Math.max(0.001, ramp(s.enter, 0.3 + i * 0.12, 0.6 + i * 0.12))); });
      for (const p of particles) {
        const k = (s.t * 0.7 + p.phase) % 1;
        p.mesh.position.lerpVectors(p.from, p.to, k);
        p.mesh.visible = s.enter >= 1;
      }
      group.rotation.y = Math.sin(s.t * 0.3) * 0.12;
      group.rotation.x = -0.1;
    },
  };
}

export async function s8Blocks(ctx: SceneCtx): Promise<Scene> {
  const c = ctx.sb.content;
  const items = (c.flow ?? (c.techStack.length >= 2 ? c.techStack : c.features.map((f) => f.text))).slice(0, 6);
  const chain = ['64', '65'].includes(ctx.sb.labels.type);
  const group = new THREE.Group();
  const lineMat = new THREE.MeshStandardMaterial({ color: ctx.theme.button, emissive: ctx.theme.button, emissiveIntensity: 0.4 });
  const blockMat = new THREE.MeshStandardMaterial({ color: '#E9EEF5', roughness: 0.35, metalness: 0.1 });
  const makeBlock = (text: string, w: number, h: number, d: number, mat: THREE.Material, fg: string) => {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 4, 0.08), mat));
    const label = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.92, h * 0.8), new THREE.MeshBasicMaterial({ map: labelTexture(ctx, text, 600, Math.round(600 * (h * 0.8) / (w * 0.92)), { fg }), transparent: true, toneMapped: false }));
    label.position.z = d / 2 + 0.005;
    g.add(label);
    return g;
  };
  const blocks: { obj: THREE.Object3D; home: THREE.Vector3; delay: number }[] = [];
  const links: THREE.Object3D[] = [];
  const packets: { mesh: THREE.Mesh; a: THREE.Vector3; b: THREE.Vector3; phase: number }[] = [];
  const pMat = new THREE.MeshBasicMaterial({ color: ctx.theme.button, toneMapped: false });
  let size: { w: number; h: number };

  if (chain) {
    // Four or more blocks wrap into two rows (snake order), so labels stay readable in every framing.
    const n = items.length;
    const rows = n >= 4 ? 2 : 1;
    const cols = Math.ceil(n / rows);
    const gap = rows === 2 ? 1.62 : 1.75, gapY = 1.5;
    const bw = rows === 2 ? 1.42 : 1.3;
    const homes = items.map((_, i) => {
      const row = Math.floor(i / cols);
      const col = row % 2 === 0 ? i % cols : cols - 1 - (i % cols);
      return new THREE.Vector3((col - (cols - 1) / 2) * gap, ((rows - 1) / 2 - row) * gapY, 0);
    });
    items.forEach((text, i) => {
      const home = homes[i]!;
      const b = makeBlock(text, bw, 1.0, 1.0, blockMat, '#0B0F14');
      group.add(b);
      blocks.push({ obj: b, home, delay: i * 0.1 });
      const prev = homes[i - 1];
      if (prev) {
        const link = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.04, 12, 32), lineMat);
        link.position.copy(prev).add(home).multiplyScalar(0.5);
        // The ring's axis points along the link: x between blocks in a row, y between rows.
        if (prev.y === home.y) link.rotation.y = Math.PI / 2;
        else link.rotation.x = Math.PI / 2;
        group.add(link);
        links.push(link);
      }
    });
    size = { w: (cols - 1) * gap + bw + 0.3, h: (rows - 1) * gapY + 1.6 };
  } else {
    const hubMat = new THREE.MeshStandardMaterial({ color: ctx.theme.button, roughness: 0.3, metalness: 0.2 });
    const hub = makeBlock(ctx.sb.project.name, 1.7, 0.85, 0.7, hubMat, ctx.theme.buttonText);
    group.add(hub);
    blocks.push({ obj: hub, home: new THREE.Vector3(0, 0, 0.2), delay: 0 });
    const n = items.length;
    items.forEach((text, i) => {
      const a = -Math.PI / 2 + (i / n) * Math.PI * 2 + Math.PI / n;
      const home = new THREE.Vector3(Math.cos(a) * 2.0, Math.sin(a) * 1.35, -0.2);
      const b = makeBlock(text, 1.35, 0.6, 0.45, blockMat, '#0B0F14');
      group.add(b);
      blocks.push({ obj: b, home, delay: 0.15 + i * 0.08 });
      const dir = new THREE.Vector3().subVectors(home, new THREE.Vector3(0, 0, 0.2));
      const len = dir.length();
      const line = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, len, 8), lineMat);
      line.position.copy(new THREE.Vector3(0, 0, 0.2)).addScaledVector(dir, 0.5);
      line.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
      group.add(line);
      links.push(line);
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 12), pMat);
      group.add(mesh);
      packets.push({ mesh, a: new THREE.Vector3(0, 0, 0.2), b: home, phase: i / n });
    });
    size = { w: 5.6, h: 3.6 };
  }
  return {
    object: group,
    size,
    floating: true,
    update(s) {
      for (const b of blocks) {
        const k = ramp(s.enter, b.delay, b.delay + 0.5, easeOutBack);
        b.obj.position.set(b.home.x, b.home.y + (1 - Math.min(1, k)) * 3, b.home.z);
        b.obj.scale.setScalar(Math.max(0.001, Math.min(1.2, k)));
      }
      links.forEach((l) => { l.visible = s.enter > 0.7; });
      for (const p of packets) {
        p.mesh.position.lerpVectors(p.a, p.b, (s.t * 0.5 + p.phase) % 1);
        p.mesh.visible = s.enter >= 1;
      }
      group.rotation.y = Math.sin(s.t * 0.3) * 0.18;
      group.rotation.x = -0.12;
    },
  };
}

/** "4.8k" → { n: 4800, unit: "" }, "99%" → { n: 99, unit: "%" }, "$1.2M" → { n: 1.2e6, unit: "$" }. Anything else (e.g. "v1.2.3") → undefined. */
export function parseQuantity(v: string): { n: number; unit: string } | undefined {
  const m = /^([^\d\s.,-]*)\s*(-?\d[\d,]*(?:\.\d+)?)\s*(?:([kmb])(?![a-z]))?\s*([^\d.,]*)$/i.exec(v.trim());
  if (!m?.[2]) return undefined;
  const n = Number(m[2].replace(/,/g, '')) * ({ k: 1e3, m: 1e6, b: 1e9 }[(m[3] ?? '').toLowerCase()] ?? 1);
  if (!Number.isFinite(n)) return undefined;
  return { n, unit: `${m[1] ?? ''}|${(m[4] ?? '').trim()}`.toLowerCase() };
}

/**
 * Bar heights for the project's numbers. Heights are proportional only when every value is a plain
 * positive number in the same unit; otherwise the bars would suggest a comparison the project never
 * made, so all bars get the same height and the value labels carry the meaning.
 */
export function barHeights(values: string[], max = 2.2, equal = 1.5): number[] {
  const q = values.map(parseQuantity);
  const comparable = q.every((x) => x !== undefined && x.n > 0 && x.unit === q[0]?.unit);
  if (!comparable) return values.map(() => equal);
  const nums = q.map((x) => x!.n);
  const top = Math.max(...nums);
  return nums.map((v) => Math.max(0.2, (v / top) * max));
}

export async function s9Charts(ctx: SceneCtx): Promise<Scene> {
  const numbers = ctx.sb.content.numbers;
  const group = new THREE.Group();
  const base = new THREE.Mesh(new RoundedBoxGeometry(4.4, 0.12, 1.6, 3, 0.05), new THREE.MeshStandardMaterial({ color: '#1C2430', roughness: 0.6 }));
  base.position.y = -1.2;
  group.add(base);
  const rnd = seeded(hashString(ctx.sb.project.name));
  const heights = numbers ? barHeights(numbers.map((n) => n.value)) : Array.from({ length: 5 }, () => (0.35 + rnd() * 0.65) * 2.2);
  const n = heights.length;
  const gap = Math.min(1.1, 4.0 / n);
  const colors = [ctx.theme.button, ctx.theme.primary, ctx.theme.accent];
  const bars: { mesh: THREE.Mesh; h: number; labels: THREE.Object3D[]; delay: number }[] = [];
  heights.forEach((h, i) => {
    const mesh = new THREE.Mesh(new RoundedBoxGeometry(gap * 0.6, 1, gap * 0.6, 3, 0.05), new THREE.MeshStandardMaterial({ color: colors[i % colors.length], roughness: 0.3, metalness: 0.15 }));
    const x = (i - (n - 1) / 2) * gap;
    mesh.position.set(x, -1.14, 0);
    group.add(mesh);
    const labels: THREE.Object3D[] = [];
    const num = numbers?.[i];
    if (num) {
      const value = new THREE.Mesh(new THREE.PlaneGeometry(gap * 0.95, gap * 0.38), new THREE.MeshBasicMaterial({ map: labelTexture(ctx, num.value, 500, 200, { fg: '#FFFFFF', weight: 800, maxLines: 1 }), transparent: true, toneMapped: false }));
      value.position.set(x, -1.14 + h + 0.25, 0.3);
      const label = new THREE.Mesh(new THREE.PlaneGeometry(gap * 0.98, gap * 0.34), new THREE.MeshBasicMaterial({ map: labelTexture(ctx, num.label, 500, 174, { fg: '#E3ECF5', weight: 600 }), transparent: true, toneMapped: false }));
      label.position.set(x, -1.52, 0.85);
      group.add(value, label);
      labels.push(value, label);
    }
    bars.push({ mesh, h, labels, delay: i * 0.1 });
  });
  return {
    object: group,
    size: { w: 4.8, h: 3.6 },
    note: numbers ? undefined : 'S9 without numbers: shape-only bars with no values.',
    update(s) {
      for (const b of bars) {
        const k = Math.max(0.001, ramp(s.enter, b.delay, b.delay + 0.7, easeOutBack));
        b.mesh.scale.y = b.h * k;
        b.mesh.position.y = -1.14 + (b.h * k) / 2;
        b.labels.forEach((l) => { l.visible = s.enter > 0.8; });
      }
      group.rotation.y = -0.25 + Math.sin(s.t * 0.3) * 0.12;
      group.rotation.x = 0.12;
    },
  };
}
