'use client';
// Plant3D: the real-time procedural tulsi (ANIMATION_STYLE.md section 7).
// droop/wet are targets; the shown values chase them like liquid. If they are omitted the
// component reads the shared turgor store (lib/turgor.ts), which is how the landing page drives it.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { chaseK, clamp01, useTurgor } from '@/lib/turgor';
import { createPlantModel } from './plantModel';
import { PlantStill } from '@/components/plant/PlantStill';

export type Plant3DProps = {
  /** 0 upright … 1 wilted. Omit to follow the shared turgor store. */
  droop?: number;
  /** soil wetness 0 … 1. Omit to follow the shared turgor store. */
  wet?: number;
  /** turn toward the pointer */
  interactive?: boolean;
  onReady?: () => void;
  /** 'side' = landing layout (right ~23%), 'center' = detail panels and stills */
  layout?: 'side' | 'center';
  /** render continuously; false stops the frame loop */
  active?: boolean;
  /** reduced motion: one still frame per change, no sway, no drops */
  reduced?: boolean;
  preserveDrawingBuffer?: boolean;
  className?: string;
  /** plant detail page: drag to rotate (no zoom or pan), polar angle held between 60° and 100° */
  orbit?: boolean;
};

const CAM_Z = 8.6, FOV = 30, LOOK_Y = 1.6;

// ---- WebGL support (read once, never during SSR) ----
let glSupport: boolean | null = null;
function readGlSupport() {
  if (glSupport === null) {
    try {
      const nogl = new URLSearchParams(window.location.search).has('nogl');
      const c = document.createElement('canvas');
      glSupport = !nogl && !!(c.getContext('webgl2') || c.getContext('webgl'));
    } catch {
      glSupport = false;
    }
  }
  return glSupport;
}
const noopSubscribe = () => () => {};
function useWebGL() {
  return useSyncExternalStore(noopSubscribe, readGlSupport, () => null);
}

/**
 * Builds the environment map and compiles every shader without blocking the main thread
 * (KHR_parallel_shader_compile via renderer.compileAsync), so the first frame never stalls.
 * On Windows, Chrome compiles WebGL shaders through D3D, which can take seconds if done synchronously.
 */
async function prepareScene(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
  const room = new RoomEnvironment();
  // Warm the room's shaders with the exact state PMREMGenerator.fromScene renders them with:
  // a linear half-float target and no tone mapping.
  const warmTarget = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, colorSpace: THREE.LinearSRGBColorSpace, depthBuffer: false });
  const prevTarget = gl.getRenderTarget(), prevTone = gl.toneMapping;
  gl.setRenderTarget(warmTarget);
  gl.toneMapping = THREE.NoToneMapping;
  const warm = gl.compileAsync(room, new THREE.PerspectiveCamera(90, 1, 0.1, 100));
  gl.setRenderTarget(prevTarget);
  gl.toneMapping = prevTone;
  await warm;
  warmTarget.dispose();

  const pmrem = new THREE.PMREMGenerator(gl);
  await warmPmremShaders(gl, pmrem);
  const env = pmrem.fromScene(room, 0.04).texture;
  pmrem.dispose();
  room.dispose();
  scene.environment = env;
  scene.environmentIntensity = 0.32;

  await gl.compileAsync(scene, camera);
  return env;
}

type PmremInternals = {
  _setSize?: (size: number) => void;
  _allocateTargets?: () => THREE.WebGLRenderTarget;
  _blurMaterial?: THREE.Material | null;
  _ggxMaterial?: THREE.Material | null;
};

/**
 * PMREMGenerator compiles its blur and GGX filter shaders synchronously inside fromScene()
 * (over a second on Windows/D3D). It allocates them in _allocateTargets() and reuses them when
 * the size matches, so we allocate early (fromScene's default size, 256) and compile them in
 * parallel. Uses three r182 internals (three is pinned to ~0.182); if they change, this is a no-op
 * and fromScene simply compiles synchronously as before.
 */
async function warmPmremShaders(gl: THREE.WebGLRenderer, pmrem: THREE.PMREMGenerator) {
  const p = pmrem as unknown as PmremInternals;
  if (typeof p._setSize !== 'function' || typeof p._allocateTargets !== 'function') return;
  p._setSize(256);
  p._allocateTargets().dispose();
  const mats = [p._blurMaterial, p._ggxMaterial].filter((m): m is THREE.Material => !!m);
  if (!mats.length) return;
  const group = new THREE.Scene();
  for (const m of mats) group.add(new THREE.Mesh(new THREE.BufferGeometry(), m));
  // Same program state as PMREM's own passes: a linear half-float target, no tone mapping.
  const target = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, colorSpace: THREE.LinearSRGBColorSpace, depthBuffer: false });
  const prev = gl.getRenderTarget();
  gl.setRenderTarget(target);
  const done = gl.compileAsync(group, new THREE.OrthographicCamera(0, 1, 0, 1, 0, 1));
  gl.setRenderTarget(prev);
  await done;
  target.dispose();
  group.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
}

type SceneProps = Plant3DProps & { compiled: boolean; onCompiled: () => void };

function PlantScene({ droop, wet, interactive, onReady, layout = 'side', reduced, compiled, onCompiled, orbit }: SceneProps) {
  const model = useMemo(() => createPlantModel(), []);
  const { gl, camera, size, invalidate } = useThree();
  const getState = useThree((s) => s.get);
  const props = useRef({ droop, wet, reduced });
  const st = useRef({ droop: 0.9, wet: 0.1, wetTarget: 0.1, lastWetIn: -1, spinY: -0.35, time: 0, pointerX: 0, ready: false, first: true });

  useEffect(() => {
    props.current = { droop, wet, reduced };
    invalidate();
  }, [droop, wet, reduced, invalidate]);

  useEffect(() => () => model.dispose(), [model]);

  // Environment (RoomEnvironment through PMREM at 0.32) + async shader compile, then start rendering.
  useEffect(() => {
    const { scene, camera: cam } = getState();
    let env: THREE.Texture | null = null, alive = true;
    prepareScene(gl, scene, cam).then((t) => {
      env = t;
      if (alive) onCompiled(); else t.dispose();
    });
    return () => {
      alive = false;
      scene.environment = null;
      env?.dispose();
    };
  }, [gl, getState, onCompiled]);

  useEffect(() => {
    if (!compiled) return;
    getState().gl.domElement.setAttribute('data-ready', '1');
    invalidate();
  }, [compiled, getState, invalidate]);

  // Layout follows the canvas size.
  useEffect(() => {
    if (!orbit) camera.lookAt(0, LOOK_Y, 0);
    const aspect = size.width / Math.max(1, size.height);
    const visW = 2 * CAM_Z * Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * aspect;
    model.layout(aspect, visW, layout);
    invalidate();
  }, [size.width, size.height, camera, model, layout, invalidate, orbit]);

  // Store-driven targets: redraw on change when the loop is on demand.
  useEffect(() => useTurgor.subscribe(() => invalidate()), [invalidate]);

  useEffect(() => {
    if (!interactive) return;
    const onMove = (e: PointerEvent) => { st.current.pointerX = (e.clientX / window.innerWidth) * 2 - 1; };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, [interactive]);

  useEffect(() => {
    if (reduced) model.clearDrops();
  }, [reduced, model]);

  useFrame((_, delta) => {
    const s = st.current, p = props.current;
    const store = useTurgor.getState();
    const droopT = clamp01(p.droop ?? store.droop);
    const wetIn = clamp01(p.wet ?? store.wet);
    if (wetIn !== s.lastWetIn) { s.lastWetIn = wetIn; s.wetTarget = wetIn; }

    if (p.reduced || s.first) {
      // Still frame (or first frame): no chase, no sway, no drops.
      s.droop = droopT; s.wet = s.wetTarget;
      if (p.reduced) {
        store.takeDrops();
        model.idle(0, -0.35, s.droop);
      }
      s.first = false;
    } else {
      const dt = Math.min(0.1, delta);
      s.time += dt;
      const k = chaseK(dt);
      s.droop += (droopT - s.droop) * k;
      s.wet += (s.wetTarget - s.wet) * k * 0.6;
      s.spinY += (-0.35 + s.pointerX * 0.45 + Math.sin(s.time * 0.12) * 0.25 - s.spinY) * k;
      model.idle(s.time, s.spinY, s.droop);
      const n = store.takeDrops();
      if (n) model.emitDrops(n);
      const landed = model.stepDrops(dt);
      if (landed) s.wetTarget = Math.min(1, s.wetTarget + 0.004 * landed);  // each drop darkens the soil a little
    }
    model.pose(s.droop, s.wet);

    if (!s.ready) {
      s.ready = true;
      if (onReady) requestAnimationFrame(() => onReady());
    }
  });

  return (
    <>
      <hemisphereLight args={[0xe4f7ea, 0x0f2620, 0.85]} />
      <directionalLight color={0xfff0d8} intensity={2.6} position={[3.2, 5.5, 4]} />
      <directionalLight color={0x6fd3e0} intensity={2.2} position={[-4.5, 3.2, -3.5]} />
      <directionalLight color={0xff6b8e} intensity={0.55} position={[3, 1.5, -4]} />
      <primitive object={model.root} />
      {orbit && (
        <OrbitControls makeDefault enableZoom={false} enablePan={false} enableDamping dampingFactor={0.08}
          minPolarAngle={Math.PI / 3} maxPolarAngle={(5 * Math.PI) / 9} target={[0, LOOK_Y, 0]} />
      )}
    </>
  );
}

/** True once the page has loaded and the browser is idle, so WebGL setup never delays first paint. */
function useAfterLoadIdle() {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    let id = 0;
    const go = () => {
      const ric = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 200));
      id = ric(() => setIdle(true), { timeout: 1500 } as IdleRequestOptions) as number;
    };
    if (document.readyState === 'complete') go(); else window.addEventListener('load', go, { once: true });
    return () => {
      window.removeEventListener('load', go);
      (window.cancelIdleCallback ?? window.clearTimeout)(id);
    };
  }, []);
  return idle;
}

export default function Plant3D(props: Plant3DProps) {
  const { active = true, reduced = false, preserveDrawingBuffer = false, className, layout = 'side' } = props;
  const webgl = useWebGL();
  const idle = useAfterLoadIdle();
  const [lost, setLost] = useState(false);
  const [compiled, setCompiled] = useState(false);
  const onCompiled = useCallback(() => setCompiled(true), []);

  if (webgl === null) return null; // server render and first client pass
  if (!webgl || lost) return <PlantStillLive {...props} layout={layout} className={className} />;
  if (!idle) return null;

  return (
    <Canvas
      className={className}
      dpr={[1, 1.75]}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance', preserveDrawingBuffer }}
      camera={{ fov: FOV, position: [0, 2.05, CAM_Z], near: 0.1, far: 60 }}
      frameloop={!compiled ? 'never' : reduced ? 'demand' : active ? 'always' : 'never'}
      style={{ pointerEvents: props.orbit ? 'auto' : 'none', touchAction: props.orbit ? 'pan-y' : undefined, opacity: compiled ? 1 : 0, transition: 'opacity .9s cubic-bezier(.22,1,.36,1)' }}
      onCreated={({ gl, camera }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.08;
        gl.outputColorSpace = THREE.SRGBColorSpace;
        gl.setClearColor(0x000000, 0);
        // Production skips the synchronous shader log read (faster; it also stops Windows'
        // D3D compiler notes on three's built-in shaders from reaching the console). Dev keeps it.
        gl.debug.checkShaderErrors = process.env.NODE_ENV !== 'production';
        camera.lookAt(0, LOOK_Y, 0);
        gl.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); setLost(true); }, { once: true });
        gl.domElement.dataset.plant = 'webgl';
      }}
    >
      <PlantScene {...props} reduced={reduced} layout={layout} compiled={compiled} onCompiled={onCompiled} />
    </Canvas>
  );
}

/** No-WebGL fallback: the pre-rendered posture that matches the current droop. */
function PlantStillLive({ droop, layout, className, onReady }: Plant3DProps) {
  const storeDroop = useTurgor((s) => s.droop);
  const d = droop ?? storeDroop;
  useEffect(() => { onReady?.(); }, [onReady]);
  return <PlantStill droop={d} layout={layout} className={className} />;
}
