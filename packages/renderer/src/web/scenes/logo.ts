// S16 logo reveal: the logo (or the project name) assembles from tiles, then a light sweep passes.
import * as THREE from 'three';
import { easeOutBack, ramp, seeded, hashString, easeInOut } from '../anim.js';
import { roundedSlab } from '../devices.js';
import { FONT, canvasTexture, drawFitted, fitFont, makeCanvas, monogram } from '../textures.js';
import type { Scene, SceneCtx } from './common.js';

const TILES = 7;

export async function logoReveal(ctx: SceneCtx): Promise<Scene> {
  const size = 1024;
  const { canvas, ctx: c } = makeCanvas(size, size);
  const hasLogo = !!ctx.logo;
  if (ctx.logo) {
    drawFitted(c, ctx.logo, size * 0.14, size * 0.14, size * 0.72, size * 0.72, 'contain');
  } else {
    // No logo: the project name (or its initials if long) as bold text.
    const name = ctx.sb.project.name;
    const text = name.length <= 10 ? name : monogram(name);
    const fs = fitFont(c, text, 800, FONT, size * 0.9, size * 0.5, 60, 1);
    c.font = `800 ${fs}px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#FFFFFF';
    c.shadowColor = 'rgba(0,0,0,0.35)';
    c.shadowBlur = 30;
    c.fillText(text, size / 2, size / 2);
    c.shadowBlur = 0;
    c.fillStyle = ctx.theme.button;
    c.fillRect(size * 0.3, size / 2 + fs * 0.62, size * 0.4, size * 0.025);
  }
  const tex = canvasTexture(canvas, ctx.stage.renderer);

  const uniforms = { uMap: { value: tex }, uSweep: { value: -1 }, uOpacity: { value: 1 } };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: 'varying vec2 vUv; varying vec3 vPos; void main(){ vUv = uv; vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D uMap; uniform float uSweep; uniform float uOpacity; varying vec2 vUv;
      void main(){ vec4 c = texture2D(uMap, vUv); float d = (vUv.x + vUv.y * 0.6) - uSweep; float band = exp(-d*d*60.0);
      gl_FragColor = vec4(c.rgb + band * 0.55 * c.a, c.a * uOpacity);
      #include <colorspace_fragment>
      }`,
    // Brand colours must stay exact: convert back to sRGB, but no tone mapping.
    toneMapped: false,
  });

  const group = new THREE.Group();
  const span = 2.4;
  const step = span / TILES;
  const rnd = seeded(hashString(ctx.sb.project.name));
  const tiles: { mesh: THREE.Mesh; from: THREE.Vector3; rot: THREE.Euler; delay: number; home: THREE.Vector3 }[] = [];
  for (let y = 0; y < TILES; y++) {
    for (let x = 0; x < TILES; x++) {
      const g = new THREE.PlaneGeometry(step, step);
      const uv = g.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + uv.getX(i)) / TILES, (y + uv.getY(i)) / TILES);
      const mesh = new THREE.Mesh(g, mat);
      const home = new THREE.Vector3(-span / 2 + step * (x + 0.5), -span / 2 + step * (y + 0.5), 0.06);
      const from = new THREE.Vector3((rnd() - 0.5) * 9, (rnd() - 0.5) * 7, 2 + rnd() * 5);
      tiles.push({ mesh, home, from, rot: new THREE.Euler((rnd() - 0.5) * 4, (rnd() - 0.5) * 4, (rnd() - 0.5) * 3), delay: rnd() * 0.35 });
      group.add(mesh);
    }
  }
  let plate: THREE.Mesh | undefined;
  if (hasLogo) {
    plate = new THREE.Mesh(roundedSlab(2.6, 2.6, 0.18, 0.5), new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.35, metalness: 0.05 }));
    plate.position.z = -0.06;
    group.add(plate);
  }
  return {
    object: group,
    size: { w: 2.8, h: 2.8 },
    floating: true,
    update(s) {
      for (const tile of tiles) {
        const k = easeOutBack(ramp(s.enter, tile.delay, tile.delay + 0.65, (x) => x));
        tile.mesh.position.lerpVectors(tile.from, tile.home, Math.min(1, k));
        if (k > 1) tile.mesh.position.z = tile.home.z + (k - 1) * 0.5;
        const r = 1 - Math.min(1, k);
        tile.mesh.rotation.set(tile.rot.x * r, tile.rot.y * r, tile.rot.z * r);
      }
      if (plate) plate.scale.setScalar(Math.max(0.001, ramp(s.enter, 0.45, 1, easeOutBack)));
      // A light sweep after the pieces land, then again every few seconds.
      const sweepT = (s.t + 1.2) % 4;
      uniforms.uSweep.value = -0.6 + easeInOut(sweepT / 1.4) * 2.4;
      group.rotation.y = Math.sin(s.t * 0.45) * 0.18;
      group.rotation.x = Math.sin(s.t * 0.3) * 0.05;
    },
  };
}
