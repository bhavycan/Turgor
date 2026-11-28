// Procedural tulsi, ported 1:1 from turgor-prototype/src/plant.js (same geometry, same numbers).
// droop 0 = fully turgid (leaves up), 1 = wilted (leaves hang, stem bends, colour fades).
// Renderer, camera and lights live in Plant3D.tsx; this file only builds and poses the model.
import * as THREE from 'three';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function canvas2d(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!] as const;
}

function leafTexture() {
  const [c, g] = canvas2d(512, 256);
  g.fillStyle = '#f6fff2'; g.fillRect(0, 0, 512, 256);
  const grd = g.createLinearGradient(0, 0, 0, 256);
  grd.addColorStop(0, '#d9ead2'); grd.addColorStop(0.5, '#ffffff'); grd.addColorStop(1, '#d9ead2');
  g.globalAlpha = 0.55; g.fillStyle = grd; g.fillRect(0, 0, 512, 256); g.globalAlpha = 1;
  g.strokeStyle = '#c3d9b9'; g.lineWidth = 7; g.lineCap = 'round';
  g.beginPath(); g.moveTo(0, 128); g.quadraticCurveTo(256, 124, 505, 128); g.stroke();
  g.strokeStyle = '#d3e5cb'; g.lineWidth = 3;
  for (let i = 1; i < 9; i++) {
    const x = i * 54;
    g.beginPath(); g.moveTo(x, 127); g.quadraticCurveTo(x + 40, 80, x + 70, 18); g.stroke();
    g.beginPath(); g.moveTo(x, 129); g.quadraticCurveTo(x + 40, 176, x + 70, 238); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function soilTexture() {
  const [c, g] = canvas2d(256, 256);
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 256, 256);
  let s = 7;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 2600; i++) {
    const v = 150 + Math.floor(rnd() * 105);
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(rnd() * 256, rnd() * 256, 1 + rnd() * 3, 1 + rnd() * 3);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function shadowTexture() {
  const [c, g] = canvas2d(128, 128);
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(4,14,11,0.85)'); grd.addColorStop(0.55, 'rgba(4,14,11,0.35)'); grd.addColorStop(1, 'rgba(4,14,11,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

// Leaf: length along +X (base at origin), width along Z, cupped upward (+Y).
function leafGeometry() {
  const geo = new THREE.PlaneGeometry(1, 1, 24, 8);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) + 0.5;
    const v = p.getY(i);
    const w = 0.46 * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.72)), 0.85) + 0.012;
    const z = v * w;
    const y = 1.5 * z * z + 0.06 * u;
    p.setXYZ(i, u, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

type Leaf = { holder: THREE.Group; pitchGroup: THREE.Group; t: number; yaw: number; n: number; up: number; down: number };
type Drop = { alive: boolean; x: number; y: number; z: number; v: number };

export type PlantModel = ReturnType<typeof createPlantModel>;

export function createPlantModel() {
  const disposables: { dispose: () => void }[] = [];
  const keep = <T extends { dispose: () => void }>(o: T) => (disposables.push(o), o);

  const root = new THREE.Group();   // whole specimen (pot + plant), moved for layout
  const spin = new THREE.Group();   // turns with pointer + idle
  root.add(spin);

  // contact shadow
  const shadowMap = keep(shadowTexture());
  const shadow = new THREE.Mesh(keep(new THREE.PlaneGeometry(2.6, 2.6)), keep(new THREE.MeshBasicMaterial({ map: shadowMap, transparent: true, depthWrite: false })));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.002; root.add(shadow);

  // pot: glazed pale ceramic so it reads on the dark canvas
  const potPts = [[0, 0], [0.5, 0], [0.55, 0.035], [0.66, 0.84], [0.715, 0.88], [0.72, 0.97], [0.69, 0.99], [0.64, 0.97], [0.61, 0.9], [0.0, 0.9]]
    .map(([r, y]) => new THREE.Vector2(r, y));
  spin.add(new THREE.Mesh(keep(new THREE.LatheGeometry(potPts, 72)),
    keep(new THREE.MeshPhysicalMaterial({ color: 0xdde6da, roughness: 0.34, clearcoat: 0.7, clearcoatRoughness: 0.25 }))));
  const band = new THREE.Mesh(keep(new THREE.TorusGeometry(0.632, 0.012, 8, 96)), keep(new THREE.MeshStandardMaterial({ color: 0x2c5446, roughness: 0.5 })));
  band.rotation.x = Math.PI / 2; band.position.y = 0.62; spin.add(band);

  // soil darkens as it gets wet
  const soilMat = keep(new THREE.MeshStandardMaterial({ color: 0x6b5240, roughness: 1, map: keep(soilTexture()) }));
  const soil = new THREE.Mesh(keep(new THREE.CircleGeometry(0.615, 48)), soilMat);
  soil.rotation.x = -Math.PI / 2; soil.position.y = 0.905; spin.add(soil);
  const soilDry = new THREE.Color(0x7a5e48), soilWet = new THREE.Color(0x2b1d15);

  // capacitive moisture probe + cable
  const probe = new THREE.Mesh(keep(new THREE.BoxGeometry(0.11, 0.52, 0.022)), keep(new THREE.MeshStandardMaterial({ color: 0x24456e, roughness: 0.45, metalness: 0.1 })));
  probe.position.set(0.33, 1.02, 0.18); probe.rotation.y = -0.5; spin.add(probe);
  const led = new THREE.Mesh(keep(new THREE.BoxGeometry(0.03, 0.03, 0.01)), keep(new THREE.MeshBasicMaterial({ color: 0x6fd3e0 })));
  led.position.set(0, 0.2, 0.014); probe.add(led);
  const cableCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.36, 1.28, 0.16), new THREE.Vector3(0.52, 1.42, 0.05), new THREE.Vector3(0.86, 1.2, -0.2), new THREE.Vector3(0.98, 0.55, -0.35), new THREE.Vector3(1.15, 0.02, -0.5)]);
  spin.add(new THREE.Mesh(keep(new THREE.TubeGeometry(cableCurve, 48, 0.012, 6)), keep(new THREE.MeshStandardMaterial({ color: 0x8faa9c, roughness: 0.6 }))));

  // stem (rebuilt only when droop changes by > 0.002)
  const stemMat = keep(new THREE.MeshStandardMaterial({ color: 0x5f8f4e, roughness: 0.6 }));
  const stem = new THREE.Mesh(new THREE.BufferGeometry(), stemMat);
  spin.add(stem);
  let curve!: THREE.CatmullRomCurve3;
  function buildStem(d: number) {
    const bend = d * d * 0.9 + d * 0.15;
    curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.88, 0),
      new THREE.Vector3(0.01, 1.45, 0),
      new THREE.Vector3(bend * 0.28, 2.1, 0.03),
      new THREE.Vector3(bend * 0.72, 2.72 - bend * 0.22, 0.06),
      new THREE.Vector3(bend * 1.05, 3.08 - bend * 0.62, 0.08),
    ]);
    const segs = 56, radial = 10;
    const geo = new THREE.TubeGeometry(curve, segs, 0.05, radial, false);
    const pos = geo.attributes.position;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs, c = curve.getPointAt(t), k = 1 - 0.68 * t;  // taper to 32% at the tip
      for (let j = 0; j <= radial; j++) {
        const idx = i * (radial + 1) + j;
        pos.setXYZ(idx, c.x + (pos.getX(idx) - c.x) * k, c.y + (pos.getY(idx) - c.y) * k, c.z + (pos.getZ(idx) - c.z) * k);
      }
    }
    geo.computeVertexNormals();
    stem.geometry.dispose();
    stem.geometry = geo;
  }

  // leaves: decussate pairs like real tulsi
  const leafGeo = keep(leafGeometry());
  const leafMat = keep(new THREE.MeshPhysicalMaterial({
    map: keep(leafTexture()), color: 0x5aa94c, roughness: 0.52, side: THREE.DoubleSide,
    sheen: 0.6, sheenColor: new THREE.Color(0xd8ffd0), sheenRoughness: 0.55, clearcoat: 0.12,
  }));
  const uni = { uCurl: { value: 0.05 }, uTime: { value: 0 } };
  leafMat.onBeforeCompile = (sh) => {
    sh.uniforms.uCurl = uni.uCurl; sh.uniforms.uTime = uni.uTime;
    sh.vertexShader = 'uniform float uCurl;\nuniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>',
      `#include <begin_vertex>
       float ph = modelMatrix[3].x * 7.0 + modelMatrix[3].y * 11.0;
       transformed.y -= uCurl * transformed.x * transformed.x;
       transformed.y += sin(uTime * 1.7 + ph + transformed.x * 3.0) * 0.012 * transformed.x;`);
  };
  const leafHealthy = new THREE.Color(0x5aa94c), leafWilt = new THREE.Color(0xa3973f);

  const nodes = [0.24, 0.41, 0.57, 0.71, 0.83];
  const sizes = [0.98, 0.88, 0.75, 0.6, 0.46];
  const leaves: Leaf[] = [];
  nodes.forEach((t, n) => {
    for (let s = 0; s < 2; s++) {
      const holder = new THREE.Group(), pitchGroup = new THREE.Group();
      holder.add(pitchGroup);
      const yaw = (n % 2 ? Math.PI / 2 : 0) + s * Math.PI + n * 0.21;
      const m = new THREE.Mesh(leafGeo, leafMat);
      const L = sizes[n] * (0.95 + 0.1 * ((n + s) % 2));
      m.scale.set(L, L, L * 1.05);
      pitchGroup.add(m);
      spin.add(holder);
      leaves.push({ holder, pitchGroup, t, yaw, n, up: 0.62 - n * 0.06, down: -1.0 + n * 0.1 });
    }
  });
  // crown: four small young leaves pointing up
  for (let k = 0; k < 4; k++) {
    const holder = new THREE.Group(), pitchGroup = new THREE.Group(); holder.add(pitchGroup);
    const m = new THREE.Mesh(leafGeo, leafMat); m.scale.setScalar(0.3); pitchGroup.add(m); spin.add(holder);
    leaves.push({ holder, pitchGroup, t: 0.96, yaw: k * Math.PI / 2 + 0.4, n: 5, up: 1.05, down: -0.2 });
  }

  // tulsi flower spike
  const spike = new THREE.Group();
  const spikeStem = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.008, 0.014, 0.42, 6)), keep(new THREE.MeshStandardMaterial({ color: 0x6b4f73, roughness: 0.6 })));
  spikeStem.position.y = 0.21;
  spike.add(spikeStem);
  const budMat = keep(new THREE.MeshStandardMaterial({ color: 0xb48ccb, roughness: 0.5 }));
  const budGeo = keep(new THREE.SphereGeometry(0.018, 8, 6));
  for (let k = 0; k < 6; k++) {
    for (let q = 0; q < 4; q++) {
      const b = new THREE.Mesh(budGeo, budMat);
      const a = q * Math.PI / 2 + k * 0.5;
      b.position.set(Math.cos(a) * 0.03, 0.08 + k * 0.06, Math.sin(a) * 0.03);
      spike.add(b);
    }
  }
  spin.add(spike);

  // water drops: one instanced draw call
  const MAXD = 90;
  const dropMesh = new THREE.InstancedMesh(keep(new THREE.SphereGeometry(0.021, 10, 8)),
    keep(new THREE.MeshPhysicalMaterial({ color: 0x7fd8e4, roughness: 0.05, metalness: 0, clearcoat: 1, transparent: true, opacity: 0.72, emissive: 0x0e4b55, emissiveIntensity: 0.25 })), MAXD);
  dropMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < MAXD; i++) dropMesh.setMatrixAt(i, zero);
  spin.add(dropMesh);
  const drops: Drop[] = Array.from({ length: MAXD }, () => ({ alive: false, x: 0, y: 0, z: 0, v: 0 }));
  let dropCursor = 0;
  const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpS = new THREE.Vector3(), tmpP = new THREE.Vector3(), tan = new THREE.Vector3();

  let builtDroop = -1;

  /** Applies posture for a droop and soil wetness. */
  function pose(droop: number, wet: number) {
    if (Math.abs(droop - builtDroop) > 0.002) { buildStem(droop); builtDroop = droop; }
    uni.uCurl.value = 0.04 + 0.5 * droop;
    leafMat.color.copy(leafHealthy).lerp(leafWilt, Math.pow(droop, 1.6) * 0.85);
    for (const L of leaves) {
      const t = Math.min(0.999, L.t);
      L.holder.position.copy(curve.getPointAt(t));
      curve.getTangentAt(t, tan);
      L.holder.rotation.set(0, L.yaw, 0);
      const dl = clamp(droop * (1.18 - 0.09 * L.n), 0, 1);  // lower, older leaves droop more
      L.pitchGroup.rotation.z = lerp(L.up, L.down, dl) - Math.asin(clamp(tan.x, -0.9, 0.9)) * 0.6 * Math.cos(L.yaw);
    }
    const tip = curve.getPointAt(1), tipT = curve.getTangentAt(1);
    spike.position.copy(tip);
    spike.rotation.z = -Math.atan2(tipT.x, tipT.y) * 0.65;
    soilMat.color.copy(soilDry).lerp(soilWet, wet);
  }

  /** Advances falling drops; returns how many landed this step. */
  function stepDrops(dt: number) {
    let landed = 0;
    for (let i = 0; i < MAXD; i++) {
      const d = drops[i];
      if (d.alive) {
        d.v -= 6.5 * dt; d.y += d.v * dt;
        if (d.y < 0.93) { d.alive = false; landed++; }
      }
      if (d.alive) {
        tmpP.set(d.x, d.y, d.z); tmpS.set(0.8, 1 + Math.min(2.2, Math.abs(d.v) * 0.35), 0.8);
        tmpM.compose(tmpP, tmpQ, tmpS);
        dropMesh.setMatrixAt(i, tmpM);
      } else {
        dropMesh.setMatrixAt(i, zero);
      }
    }
    dropMesh.instanceMatrix.needsUpdate = true;
    return landed;
  }

  function emitDrops(n: number) {
    for (let i = 0; i < n; i++) {
      const d = drops[dropCursor]; dropCursor = (dropCursor + 1) % MAXD;
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * 0.5;
      d.alive = true; d.x = Math.cos(a) * r; d.z = Math.sin(a) * r; d.y = 3.3 + Math.random() * 0.9; d.v = -0.4 - Math.random() * 0.6;
    }
  }

  function clearDrops() {
    for (let i = 0; i < MAXD; i++) { drops[i].alive = false; dropMesh.setMatrixAt(i, zero); }
    dropMesh.instanceMatrix.needsUpdate = true;
  }

  /** Places the specimen for the viewport (prototype resize() logic). */
  function layout(aspect: number, visW: number, mode: 'side' | 'center') {
    let x: number, y: number, s: number;
    if (mode === 'center') { x = 0; y = 0.12; s = 0.98; }
    else if (aspect < 0.8) { x = 0.2 * visW; y = -0.62; s = 0.62; }  // phones: lower half
    else if (aspect < 1.2) { x = 0.24 * visW; y = -0.2; s = 0.85; }
    else { x = 0.23 * visW; y = -0.05; s = 1; }
    root.position.set(x, y, 0);
    root.scale.setScalar(s);
  }

  /** Idle life: sway, flutter, slow turn toward the pointer. */
  function idle(time: number, spinY: number, droop: number) {
    spin.rotation.y = spinY;
    spin.rotation.z = Math.sin(time * 0.7) * 0.012 * (1 + droop);
    uni.uTime.value = time;
  }

  function dispose() {
    stem.geometry.dispose();
    dropMesh.dispose();
    for (const d of disposables) d.dispose();
  }

  buildStem(0.9);
  pose(0.9, 0.1);

  return { root, pose, stepDrops, emitDrops, clearDrops, layout, idle, dispose };
}
