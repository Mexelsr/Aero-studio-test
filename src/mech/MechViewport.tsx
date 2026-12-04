import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { applyPoseToMechRig, buildAeroStriderMech } from './buildMech';
import { CameraPresetId, computeMechPose, WalkMode } from './kinematics';
import { createMechMaterials } from './materials';

export interface MechViewportProps {
  walkMode: WalkMode;
  speedMultiplier: number;
  cameraPreset: CameraPresetId;
  cameraTrigger: number;
  onTelemetry?: (info: { speedMps: number; strideHz: number; headingDeg: number }) => void;
}

const CAMERA_PRESETS: Record<
  CameraPresetId,
  { offset: [number, number, number]; target: [number, number, number] }
> = {
  hero: { offset: [6.0, 3.15, 7.0], target: [0, 2.05, 0.05] },
  side: { offset: [8.4, 2.45, 0.0], target: [0, 1.95, 0.0] },
  front: { offset: [0.0, 2.5, 8.2], target: [0, 2.0, 0.0] },
  rear: { offset: [-5.2, 3.1, -7.0], target: [0, 2.0, 0.0] },
  low: { offset: [4.2, 1.05, 5.4], target: [0, 2.25, 0.1] },
};

// Module-level reusable math helpers (zero per-frame allocations)
const _camGoalPos = new THREE.Vector3();
const _camGoalTarget = new THREE.Vector3();
const _dummy = new THREE.Object3D();

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function MechViewport({
  walkMode,
  speedMultiplier,
  cameraPreset,
  cameraTrigger,
  onTelemetry,
}: MechViewportProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);

  // Live refs so React HUD updates never tear down or reset the WebGL scene
  const walkModeRef = useRef<WalkMode>(walkMode);
  const speedRef = useRef<number>(speedMultiplier);
  const onTelemetryRef = useRef(onTelemetry);
  const transitionRef = useRef<{
    active: boolean;
    preset: CameraPresetId;
  }>({ active: false, preset: cameraPreset });

  useEffect(() => {
    walkModeRef.current = walkMode;
  }, [walkMode]);

  useEffect(() => {
    speedRef.current = speedMultiplier;
  }, [speedMultiplier]);

  useEffect(() => {
    onTelemetryRef.current = onTelemetry;
  }, [onTelemetry]);

  useEffect(() => {
    transitionRef.current = { active: true, preset: cameraPreset };
  }, [cameraPreset, cameraTrigger]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError('WebGL rendering context could not be initialized on this device.');
      return;
    }

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.setAttribute('data-testid', 'mech-webgl-canvas');

    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const skyColor = new THREE.Color(0xdce4ec);
    scene.background = skyColor;
    scene.fog = new THREE.FogExp2(0xdce4ec, 0.014);

    // Studio IBL environment map for metallic joints and smoked glass canopy
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 160);
    const initPreset = CAMERA_PRESETS[cameraPreset];
    camera.position.set(...initPreset.offset);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...initPreset.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 3.2;
    controls.maxDistance = 24;
    controls.maxPolarAngle = Math.PI * 0.485;
    controls.minPolarAngle = 0.12;
    controls.update();

    const onControlsStart = () => {
      transitionRef.current.active = false;
    };
    controls.addEventListener('start', onControlsStart);

    // 3-point warm/cool lighting rig (<= 1 shadow caster)
    const hemiLight = new THREE.HemisphereLight(0xeef5fc, 0x7b8694, 1.05);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff4e0, 2.35);
    keyLight.position.set(9, 14, 10);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 36;
    const d = 6.5;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);
    scene.add(keyLight.target);

    const rimLight = new THREE.DirectionalLight(0xaad0ff, 1.15);
    rimLight.position.set(-10, 7, -9);
    scene.add(rimLight);

    // Procedural materials + hero walking mech
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const mats = createMechMaterials(maxAniso, isSoftwareGl);
    const mechRig = buildAeroStriderMech(mats);
    scene.add(mechRig.root);

    // Concrete proving ground tarmac (140m x 140m, 14 texture repeats -> 10m per tile)
    const groundSize = 140;
    const tileMeters = groundSize / 14;
    const groundGeo = new THREE.PlaneGeometry(groundSize, groundSize, 1, 1);
    const groundMesh = new THREE.Mesh(groundGeo, mats.groundMat);
    groundMesh.rotation.x = -Math.PI * 0.5;
    groundMesh.receiveShadow = true;
    scene.add(groundMesh);

    // Instanced runway boundary bollards (32 markers along left/right lanes for motion scale)
    const pylonCount = 32;
    const bollardGeo = new THREE.CylinderGeometry(0.11, 0.15, 0.72, 10);
    const bollardMat = new THREE.MeshStandardMaterial({
      color: 0x4b5563,
      roughness: 0.62,
      metalness: 0.35,
    });
    const bollards = new THREE.InstancedMesh(bollardGeo, bollardMat, pylonCount);
    bollards.castShadow = !isSoftwareGl;
    bollards.receiveShadow = true;
    bollards.frustumCulled = false;

    const bollardZ: number[] = [];
    const bollardX: number[] = [];
    for (let i = 0; i < pylonCount; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      const laneIndex = Math.floor(i / 2);
      bollardX.push(side * 6.5);
      bollardZ.push(-38 + laneIndex * 5.0);
    }
    const updateBollardMatrices = () => {
      for (let i = 0; i < pylonCount; i++) {
        _dummy.position.set(bollardX[i], 0.36, bollardZ[i]);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.setScalar(1);
        _dummy.updateMatrix();
        bollards.setMatrixAt(i, _dummy.matrix);
      }
      bollards.instanceMatrix.needsUpdate = true;
    };
    updateBollardMatrices();
    bollards.computeBoundingSphere();
    scene.add(bollards);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Keyboard state for manual WASD / Arrow walking
    const keys: Record<string, boolean> = {};
    const onKeyDown = (e: KeyboardEvent) => {
      keys[e.code] = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keys[e.code] = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const onResize = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      if (isSoftwareGl) {
        renderer.render(scene, camera);
      }
    };
    window.addEventListener('resize', onResize);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('WebGL context lost. Waiting to restore graphics state...');
    };
    const onContextRestored = () => {
      setWebglError(null);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    // Simulation state
    let cyclePhase = 0.08;
    let walkBlend = walkModeRef.current === 'patrol' ? 1 : 0;
    let mechX = 0;
    let mechZ = 0;
    let heading = 0;
    let lastTime = performance.now();
    let elapsedSec = 0;
    let lastTelemetryReport = 0;
    let frameId = 0;
    let timerId = 0;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const startedAt = performance.now();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
          const timedOut = performance.now() - startedAt > 140;
          if (state === gl.UNSIGNALED && !timedOut) {
            timerId = window.setTimeout(poll, 8);
          } else {
            if (sync) gl.deleteSync(sync);
            timerId = window.setTimeout(() => {
              if (!disposed) frameId = requestAnimationFrame(cb);
            }, 80);
          }
        };
        timerId = window.setTimeout(poll, 8);
      } else {
        timerId = window.setTimeout(() => {
          if (!disposed) frameId = requestAnimationFrame(cb);
        }, 80);
      }
    };

    const tick = () => {
      if (disposed) return;

      const now = performance.now();
      const dt = Math.min((now - lastTime) * 0.001, 0.1);
      lastTime = now;
      elapsedSec += dt;

      const mode = walkModeRef.current;
      const speedMult = speedRef.current;

      // Determine target walk blend and steering input
      let targetBlend = 0;
      let turnRate = 0;
      let manualDriveInput = 0;

      if (mode === 'patrol') {
        targetBlend = 1;
      } else if (mode === 'manual') {
        const forward = keys['KeyW'] || keys['ArrowUp'] ? 1 : 0;
        const backward = keys['KeyS'] || keys['ArrowDown'] ? 1 : 0;
        const turnLeft = keys['KeyA'] || keys['ArrowLeft'] ? 1 : 0;
        const turnRight = keys['KeyD'] || keys['ArrowRight'] ? 1 : 0;

        manualDriveInput = forward - backward;
        turnRate = turnLeft - turnRight;

        if (Math.abs(manualDriveInput) > 0 || Math.abs(turnRate) > 0) {
          targetBlend = 1;
        }
      }

      // Smoothly damp walkBlend so transitions between standing and walking have weight
      walkBlend = THREE.MathUtils.damp(walkBlend, targetBlend, 5.5, dt);

      // Advance gait cycle phase (idle still gently breathes at slower rate)
      const cycleHz = 0.82 * speedMult;
      const phaseRate = walkBlend > 0.02 ? cycleHz : 0.28;
      const directionSign = mode === 'manual' && manualDriveInput < 0 ? -1 : 1;
      cyclePhase += dt * phaseRate * directionSign;

      const pose = computeMechPose({
        cyclePhase,
        walkBlend,
        speedMultiplier: speedMult,
        turnRate,
      });

      applyPoseToMechRig(mechRig, pose, elapsedSec, speedMult);

      // Update world travel or treadmill ground sync
      if (mode === 'patrol') {
        // Recenter mech smoothly at origin while scrolling tarmac & bollards backward
        mechX = THREE.MathUtils.damp(mechX, 0, 4.0, dt);
        mechZ = THREE.MathUtils.damp(mechZ, 0, 4.0, dt);
        heading = THREE.MathUtils.damp(heading, 0, 4.0, dt);

        const travelDelta = pose.groundSpeed * dt;
        mats.groundMat.map!.offset.y -= travelDelta / tileMeters;

        for (let i = 0; i < pylonCount; i++) {
          bollardZ[i] -= travelDelta;
          if (bollardZ[i] < -40) {
            bollardZ[i] += 80;
          }
        }
        updateBollardMatrices();
      } else if (mode === 'manual') {
        if (Math.abs(turnRate) > 0.01) {
          heading += turnRate * 1.45 * dt;
        }
        const moveStep = pose.groundSpeed * directionSign * dt;
        mechX += Math.sin(heading) * moveStep;
        mechZ += Math.cos(heading) * moveStep;

        // Keep mech inside proving ground radius (38m)
        const distFromCenter = Math.hypot(mechX, mechZ);
        if (distFromCenter > 38) {
          mechX *= 38 / distFromCenter;
          mechZ *= 38 / distFromCenter;
        }

        // Keep ground plane centered beneath mech in manual roam
        groundMesh.position.set(
          Math.round(mechX / tileMeters) * tileMeters,
          0,
          Math.round(mechZ / tileMeters) * tileMeters,
        );
      }

      mechRig.root.position.set(mechX, 0, mechZ);
      mechRig.root.rotation.y = heading;

      // Keep key shadow frustum locked on the mech
      keyLight.position.set(mechX + 9, 14, mechZ + 10);
      keyLight.target.position.set(mechX, 1.4, mechZ);

      // Smooth camera preset transition or follow-target tracking
      if (transitionRef.current.active) {
        const presetCfg = CAMERA_PRESETS[transitionRef.current.preset];
        _camGoalTarget.set(
          mechX + presetCfg.target[0],
          presetCfg.target[1],
          mechZ + presetCfg.target[2],
        );
        _camGoalPos.set(
          mechX + presetCfg.offset[0],
          presetCfg.offset[1],
          mechZ + presetCfg.offset[2],
        );

        controls.target.lerp(_camGoalTarget, 1 - Math.exp(-6.5 * dt));
        camera.position.lerp(_camGoalPos, 1 - Math.exp(-6.5 * dt));

        if (
          camera.position.distanceTo(_camGoalPos) < 0.03 &&
          controls.target.distanceTo(_camGoalTarget) < 0.03
        ) {
          transitionRef.current.active = false;
        }
      } else if (mode === 'manual') {
        // Gently follow mech translation without overriding user orbit angles
        const dx = mechX - controls.target.x;
        const dz = mechZ - controls.target.z;
        const followAlpha = 1 - Math.exp(-4.5 * dt);
        controls.target.x += dx * followAlpha;
        controls.target.z += dz * followAlpha;
        camera.position.x += dx * followAlpha;
        camera.position.z += dz * followAlpha;
      }

      controls.update();
      renderer.render(scene, camera);

      // Throttled telemetry callback (<= 6Hz) so React never re-renders at 60Hz
      if (now - lastTelemetryReport > 180) {
        lastTelemetryReport = now;
        onTelemetryRef.current?.({
          speedMps: Number((pose.groundSpeed * (mode === 'idle' ? 0 : 1)).toFixed(2)),
          strideHz: Number((walkBlend > 0.05 ? cycleHz : 0).toFixed(2)),
          headingDeg: Math.round(((heading * 180) / Math.PI) % 360),
        });
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    // Start loop
    if (isSoftwareGl) {
      renderer.render(scene, camera);
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(timerId);
      controls.removeEventListener('start', onControlsStart);
      controls.dispose();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      mechRig.disposeGeometries();
      groundGeo.dispose();
      bollardGeo.dispose();
      bollardMat.dispose();
      mats.dispose();
      envTarget.dispose();
      renderer.dispose();

      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (webglError) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center bg-[#dce4ec] text-slate-800 p-8 text-center">
        <img
          src="/assets/aistudio/image_6035c593.png"
          alt="AERO-17 Strider reference preview"
          className="w-72 h-72 object-contain mb-4"
        />
        <p className="text-base font-medium text-slate-900">{webglError}</p>
      </div>
    );
  }

  return <div ref={mountRef} className="w-full h-full relative" />;
}
