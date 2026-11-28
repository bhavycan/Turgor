// Turgor 3D plant: a procedural tulsi whose posture follows soil moisture.
// droop 0 = fully turgid (leaves up), 1 = wilted (leaves hang, stem bends, colour fades).
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;

function leafTexture() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#f6fff2'; g.fillRect(0, 0, 512, 256);
  // soft darker edge toward the margin
  const grd = g.createLinearGradient(0, 0, 0, 256);
  grd.addColorStop(0, '#d9ead2'); grd.addColorStop(0.5, '#ffffff'); grd.addColorStop(1, '#d9ead2');
  g.globalAlpha = 0.55; g.fillStyle = grd; g.fillRect(0, 0, 512, 256); g.globalAlpha = 1;
  // midrib along the length (u axis)
  g.strokeStyle = '#c3d9b9'; g.lineWidth = 7; g.lineCap = 'round';
  g.beginPath(); g.moveTo(0, 128); g.quadraticCurveTo(256, 124, 505, 128); g.stroke();
  // lateral veins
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
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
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
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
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
    const u = p.getX(i) + 0.5;           // 0..1 along length
    const v = p.getY(i);                 // -0.5..0.5 across
    const w = 0.46 * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.72)), 0.85) + 0.012;
    const z = v * w;
    const y = 1.5 * z * z + 0.06 * u;    // cup + slight lift
    p.setXYZ(i, u, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

export function createPlant(canvas, { reduced = false, center = false, preserve = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: preserve });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.32;

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60);
  camera.position.set(0, 2.05, 8.6);
  const lookY = 1.6;
  camera.lookAt(0, lookY, 0);

  scene.add(new THREE.HemisphereLight(0xe4f7ea, 0x0f2620, 0.85));
  const key = new THREE.DirectionalLight(0xfff0d8, 2.6); key.position.set(3.2, 5.5, 4); scene.add(key);
  const rim = new THREE.DirectionalLight(0x6fd3e0, 2.2); rim.position.set(-4.5, 3.2, -3.5); scene.add(rim);
  const back = new THREE.DirectionalLight(0xff6b8e, 0.55); back.position.set(3, 1.5, -4); scene.add(back);

  const root = new THREE.Group();          // whole specimen (pot + plant), moved for layout
  const spin = new THREE.Group();          // turns with pointer + idle
  root.add(spin);
  scene.add(root);

  // contact shadow
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.002; root.add(shadow);

  // pot: glazed pale ceramic so it reads on the dark canvas
  const potPts = [[0, 0], [0.5, 0], [0.55, 0.035], [0.66, 0.84], [0.715, 0.88], [0.72, 0.97], [0.69, 0.99], [0.64, 0.97], [0.61, 0.9], [0.0, 0.9]]
    .map(([r, y]) => new THREE.Vector2(r, y));
  const pot = new THREE.Mesh(new THREE.LatheGeometry(potPts, 72),
    new THREE.MeshPhysicalMaterial({ color: 0xdde6da, roughness: 0.34, clearcoat: 0.7, clearcoatRoughness: 0.25 }));
  spin.add(pot);
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.632, 0.012, 8, 96),
    new THREE.MeshStandardMaterial({ color: 0x2c5446, roughness: 0.5 }));
  band.rotation.x = Math.PI / 2; band.position.y = 0.62; band.scale.set(1, 1, 1); spin.add(band);

  // soil darkens as it gets wet
  const soilMat = new THREE.MeshStandardMaterial({ color: 0x6b5240, roughness: 1, map: soilTexture() });
  const soil = new THREE.Mesh(new THREE.CircleGeometry(0.615, 48), soilMat);
  soil.rotation.x = -Math.PI / 2; soil.position.y = 0.905; spin.add(soil);
  const soilDry = new THREE.Color(0x7a5e48), soilWet = new THREE.Color(0x2b1d15);

  // capacitive moisture probe + cable
  const probe = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.52, 0.022), new THREE.MeshStandardMaterial({ color: 0x24456e, roughness: 0.45, metalness: 0.1 }));
  probe.position.set(0.33, 1.02, 0.18); probe.rotation.y = -0.5; spin.add(probe);
  const led = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.01), new THREE.MeshBasicMaterial({ color: 0x6fd3e0 }));
  led.position.set(0, 0.2, 0.014); probe.add(led);
  const cableCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.36, 1.28, 0.16), new THREE.Vector3(0.52, 1.42, 0.05), new THREE.Vector3(0.86, 1.2, -0.2), new THREE.Vector3(0.98, 0.55, -0.35), new THREE.Vector3(1.15, 0.02, -0.5)]);
  spin.add(new THREE.Mesh(new THREE.TubeGeometry(cableCurve, 48, 0.012, 6), new THREE.MeshStandardMaterial({ color: 0x8faa9c, roughness: 0.6 })));

  // stem (rebuilt when droop changes)
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x5f8f4e, roughness: 0.6 });
  const stem = new THREE.Mesh(new THREE.BufferGeometry(), stemMat);
  spin.add(stem);
  let curve = null;
  function buildStem(d) {
    const bend = d * d * 0.9 + d * 0.15;
    curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.88, 0),
      new THREE.Vector3(0.01, 1.45, 0),
      new THREE.Vector3(bend * 0.28, 2.1, 0.03),
      new THREE.Vector3(bend * 0.72, 2.72 - bend * 0.22, 0.06),
      new THREE.Vector3(bend * 1.05, 3.08 - bend * 0.62, 0.08)
    ]);
    const segs = 56, radial = 10;
    const geo = new THREE.TubeGeometry(curve, segs, 0.05, radial, false);
    const pos = geo.attributes.position;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs, c = curve.getPointAt(t), k = 1 - 0.68 * t;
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
  const leafGeo = leafGeometry();
  const leafMat = new THREE.MeshPhysicalMaterial({
    map: leafTexture(), color: 0x5aa94c, roughness: 0.52, side: THREE.DoubleSide,
    sheen: 0.6, sheenColor: new THREE.Color(0xd8ffd0), sheenRoughness: 0.55, clearcoat: 0.12
  });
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
  const leaves = [];
  nodes.forEach((t, n) => {
    for (let s = 0; s < 2; s++) {
      const holder = new THREE.Group();
      const yaw = (n % 2 ? Math.PI / 2 : 0) + s * Math.PI + (n * 0.21);
      const pitchGroup = new THREE.Group();
      holder.add(pitchGroup);
      const m = new THREE.Mesh(leafGeo, leafMat);
      const L = sizes[n] * (0.95 + 0.1 * ((n + s) % 2));
      m.scale.set(L, L, L * 1.05);
      pitchGroup.add(m);
      spin.add(holder);
      leaves.push({ holder, pitchGroup, t, yaw, n, up: 0.62 - n * 0.06, down: -1.0 + n * 0.1, seed: n * 1.7 + s * 2.3 });
    }
  });
  // crown: four small young leaves pointing up
  for (let k = 0; k < 4; k++) {
    const holder = new THREE.Group(), pitchGroup = new THREE.Group(); holder.add(pitchGroup);
    const m = new THREE.Mesh(leafGeo, leafMat); m.scale.setScalar(0.3); pitchGroup.add(m); spin.add(holder);
    leaves.push({ holder, pitchGroup, t: 0.96, yaw: k * Math.PI / 2 + 0.4, n: 5, up: 1.05, down: -0.2, seed: 9 + k });
  }
  // tulsi flower spike
  const spike = new THREE.Group();
  spike.add(new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.014, 0.42, 6), new THREE.MeshStandardMaterial({ color: 0x6b4f73, roughness: 0.6 })));
  spike.children[0].position.y = 0.21;
  const budMat = new THREE.MeshStandardMaterial({ color: 0xb48ccb, roughness: 0.5 });
  for (let k = 0; k < 6; k++) {
    for (let q = 0; q < 4; q++) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), budMat);
      const a = q * Math.PI / 2 + k * 0.5;
      b.position.set(Math.cos(a) * 0.03, 0.08 + k * 0.06, Math.sin(a) * 0.03);
      spike.add(b);
    }
  }
  spin.add(spike);

  // water drops
  const MAXD = 90;
  const dropMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.021, 10, 8),
    new THREE.MeshPhysicalMaterial({ color: 0x7fd8e4, roughness: 0.05, metalness: 0, clearcoat: 1, transparent: true, opacity: 0.72, emissive: 0x0e4b55, emissiveIntensity: 0.25 }), MAXD);
  dropMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  spin.add(dropMesh);
  const drops = Array.from({ length: MAXD }, () => ({ alive: false, x: 0, y: 0, z: 0, v: 0 }));
  let dropCursor = 0;
  const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpS = new THREE.Vector3(), tmpP = new THREE.Vector3();

  // state
  let droopTarget = 0.9, droop = 0.9, builtDroop = -1;
  let pointerX = 0, spinY = -0.35, visible = true, rafId = 0, last = 0, time = 0;
  let layoutX = 0.2, layoutY = 0, layoutS = 1;
  let wetTarget = 0.1, wet = 0.1;

  function pose() {
    if (Math.abs(droop - builtDroop) > 0.002) { buildStem(droop); builtDroop = droop; }
    uni.uCurl.value = 0.04 + 0.5 * droop;
    leafMat.color.copy(leafHealthy).lerp(leafWilt, Math.pow(droop, 1.6) * 0.85);
    const tan = new THREE.Vector3();
    for (const L of leaves) {
      const p = curve.getPointAt(Math.min(0.999, L.t));
      L.holder.position.copy(p);
      curve.getTangentAt(Math.min(0.999, L.t), tan);
      L.holder.rotation.set(0, L.yaw, 0);
      const dl = clamp(droop * (1.18 - 0.09 * L.n), 0, 1);
      L.pitchGroup.rotation.z = lerp(L.up, L.down, dl) - Math.asin(clamp(tan.x, -0.9, 0.9)) * 0.6 * Math.cos(L.yaw);
    }
    const tip = curve.getPointAt(1), tipT = curve.getTangentAt(1);
    spike.position.copy(tip);
    spike.rotation.z = -Math.atan2(tipT.x, tipT.y) * 0.65;
    soilMat.color.copy(soilDry).lerp(soilWet, wet);
  }

  function resize() {
    const w = canvas.clientWidth || window.innerWidth, h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const visH = 2 * camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const visW = visH * camera.aspect;
    if (center) { layoutX = 0; layoutY = 0.12; layoutS = 0.98; }
    else if (camera.aspect < 0.8) { layoutX = 0.2 * visW; layoutY = -0.62; layoutS = 0.62; }
    else if (camera.aspect < 1.2) { layoutX = 0.24 * visW; layoutY = -0.2; layoutS = 0.85; }
    else { layoutX = 0.23 * visW; layoutY = -0.05; layoutS = 1; }
    root.position.set(layoutX, layoutY, 0);
    root.scale.setScalar(layoutS);
    render();
  }

  function stepDrops(dt) {
    let any = false;
    for (let i = 0; i < MAXD; i++) {
      const d = drops[i];
      if (d.alive) {
        d.v -= 6.5 * dt; d.y += d.v * dt;
        if (d.y < 0.93) { d.alive = false; wetTarget = Math.min(1, wetTarget + 0.004); }
      }
      if (d.alive) {
        any = true;
        tmpP.set(d.x, d.y, d.z); tmpS.set(0.8, 1 + Math.min(2.2, Math.abs(d.v) * 0.35), 0.8);
        tmpM.compose(tmpP, tmpQ, tmpS);
      } else {
        tmpM.makeScale(0, 0, 0);
      }
      dropMesh.setMatrixAt(i, tmpM);
    }
    dropMesh.instanceMatrix.needsUpdate = true;
    return any;
  }

  function render() { pose(); renderer.render(scene, camera); }

  function tick(now) {
    rafId = 0;
    if (!visible) return;
    const dt = Math.min(0.1, (now - (last || now)) / 1000);
    last = now;
    time += dt;
    const k = 1 - Math.pow(1 - 0.07, dt * 60);
    droop += (droopTarget - droop) * k;
    wet += (wetTarget - wet) * k * 0.6;
    spinY += ((-0.35 + pointerX * 0.45 + Math.sin(time * 0.12) * 0.25) - spinY) * k;
    spin.rotation.y = spinY;
    spin.rotation.z = Math.sin(time * 0.7) * 0.012 * (1 + droop);
    uni.uTime.value = time;
    stepDrops(dt);
    render();
    rafId = requestAnimationFrame(tick);
  }

  function start() { if (!rafId && visible && !reduced) { last = 0; rafId = requestAnimationFrame(tick); } }
  function stop() { if (rafId) cancelAnimationFrame(rafId); rafId = 0; }

  window.addEventListener('pointermove', (e) => { pointerX = (e.clientX / window.innerWidth) * 2 - 1; }, { passive: true });
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); else start(); });

  buildStem(droop);
  resize();
  start();

  return {
    setDroop(v, instant = false) {
      droopTarget = clamp(v, 0, 1);
      if (instant || reduced) { droop = droopTarget; if (reduced) render(); }
    },
    setWet(v, instant = false) { wetTarget = clamp(v, 0, 1); if (instant || reduced) { wet = wetTarget; if (reduced) render(); } },
    emitDrops(n) {
      if (reduced) return;
      for (let i = 0; i < n; i++) {
        const d = drops[dropCursor]; dropCursor = (dropCursor + 1) % MAXD;
        const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * 0.5;
        d.alive = true; d.x = Math.cos(a) * r; d.z = Math.sin(a) * r; d.y = 3.3 + Math.random() * 0.9; d.v = -0.4 - Math.random() * 0.6;
      }
    },
    setVisible(v) { visible = v; if (v) { start(); if (reduced) render(); } else stop(); },
    get droop() { return droop; },
    setSpin(v) { spinY = v; spin.rotation.y = v; },
    render, resize
  };
}
