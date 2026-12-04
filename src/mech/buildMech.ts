import * as THREE from 'three';
import { DEFAULT_MECH_DIMENSIONS, MechPose } from './kinematics';
import { MechMaterials } from './materials';

export interface BuiltLegRig {
  hipPivot: THREE.Group;
  kneePivot: THREE.Group;
  anklePivot: THREE.Group;
  footShadow: THREE.Mesh;
}

export interface BuiltMechRig {
  root: THREE.Group;
  pelvisGroup: THREE.Group;
  leftLeg: BuiltLegRig;
  rightLeg: BuiltLegRig;
  bodyShadow: THREE.Mesh;
  turbineRotors: THREE.Object3D[];
  thrusterGlows: THREE.Mesh[];
  antennas: THREE.Object3D[];
  ventralTurret: THREE.Group;
  disposeGeometries: () => void;
}

/**
 * Generates a smooth lofted fuselage BufferGeometry along Z from nose (+Z) to tail (-Z)
 * with authentic jet-strider cross-sections (pointed nose, dorsal cockpit spine, wide mid-deck).
 */
function createLoftedFuselageGeometry(
  zStart: number,
  zEnd: number,
  rings: number,
  radialSegments: number,
  profileFn: (u: number) => {
    halfWidth: number;
    topY: number;
    bottomY: number;
    chineSharpness: number;
  },
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= rings; i++) {
    const u = i / rings;
    const z = THREE.MathUtils.lerp(zStart, zEnd, u);
    const { halfWidth, topY, bottomY, chineSharpness } = profileFn(u);
    const midY = (topY + bottomY) * 0.5;
    const halfH = (topY - bottomY) * 0.5;

    for (let j = 0; j <= radialSegments; j++) {
      const v = j / radialSegments;
      const theta = v * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      // Super-ellipse shaping gives crisp aerospace chine edges along the sides
      const exp = 1 / (1 + chineSharpness * 0.45);
      const sx = Math.sign(cosT) * Math.pow(Math.abs(cosT), exp);
      const sy = Math.sign(sinT) * Math.pow(Math.abs(sinT), exp);

      const x = sx * halfWidth;
      const y = midY + sy * halfH;

      positions.push(x, y, z);
      uvs.push(v * 2, u * 2);
    }
  }

  const stride = radialSegments + 1;
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createExtrudedWingFin(
  points: [number, number][],
  thickness: number,
  bevelSize = 0.025,
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    shape.lineTo(points[i][0], points[i][1]);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: bevelSize,
    bevelSize,
    bevelSegments: 2,
    steps: 1,
  });
  geo.translate(0, 0, -thickness * 0.5);
  return geo;
}

export function buildAeroStriderMech(mats: MechMaterials): BuiltMechRig {
  const geometries: THREE.BufferGeometry[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };

  const setShadows = (obj: THREE.Object3D, cast = true, receive = true) => {
    obj.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        child.castShadow = cast;
        child.receiveShadow = receive;
      }
    });
  };

  const root = new THREE.Group();
  root.name = 'Aero17StriderRoot';

  const pelvisGroup = new THREE.Group();
  pelvisGroup.name = 'PelvisFuselageGroup';
  pelvisGroup.rotation.order = 'YXZ';
  pelvisGroup.position.set(0, DEFAULT_MECH_DIMENSIONS.hipHeightIdle, 0);
  root.add(pelvisGroup);

  // =========================================================================
  // 1. PRIMARY SILHOUETTE: AMBER AERODYNAMIC FUSELAGE + OFF-WHITE LOWER CHEEK
  // =========================================================================
  const upperHullGeo = trackGeo(
    createLoftedFuselageGeometry(1.74, -1.52, 28, 28, (u) => {
      // u = 0 at rounded nose tip (+1.74), u = 1 at rear exhaust (-1.52)
      const noseProfile = Math.pow(Math.sin(Math.min(u * 1.45, 1) * (Math.PI * 0.5)), 0.72);
      const tailTaper = u > 0.72 ? 1 - ((u - 0.72) / 0.28) * 0.52 : 1;
      const halfWidth = 0.09 + 0.60 * noseProfile * tailTaper;

      // Nose droops smoothly downward at tip (+Z), spine rises over cockpit and dorsal hump
      const noseDroop = -0.18 * Math.pow(1 - Math.min(u / 0.36, 1), 1.5);
      const hump = Math.sin(Math.min(u * 1.15, 1) * Math.PI) * 0.58;
      const topY = 0.10 + noseDroop + hump + (u > 0.38 && u < 0.78 ? 0.14 : 0);
      const bottomY = -0.11 + noseDroop * 0.75 - Math.sin(u * Math.PI) * 0.08;
      return {
        halfWidth,
        topY,
        bottomY,
        chineSharpness: 0.85,
      };
    }),
  );
  const upperHullMesh = new THREE.Mesh(upperHullGeo, mats.amberHull);
  pelvisGroup.add(upperHullMesh);

  // Off-white / cream lower cheek fairing wrapping the nose chin and belly chine
  const lowerCheekGeo = trackGeo(
    createLoftedFuselageGeometry(1.72, 0.08, 18, 22, (u) => {
      const noseProfile = Math.pow(Math.sin(Math.min(u * 1.30, 1) * (Math.PI * 0.5)), 0.72);
      const halfWidth = 0.08 + 0.54 * noseProfile;
      const noseDroop = -0.18 * Math.pow(1 - Math.min(u / 0.45, 1), 1.5);
      return {
        halfWidth,
        topY: -0.02 + noseDroop * 0.85,
        bottomY: -0.32 + noseDroop * 0.7 - u * 0.10,
        chineSharpness: 0.7,
      };
    }),
  );
  const lowerCheekMesh = new THREE.Mesh(lowerCheekGeo, mats.creamNoseTrim);
  pelvisGroup.add(lowerCheekMesh);

  // Dorsal spine air-intake cowling behind cockpit
  const spineGeo = trackGeo(
    createExtrudedWingFin(
      [
        [0.45, 0.52],
        [-0.35, 0.74],
        [-1.15, 0.66],
        [-1.38, 0.36],
        [-0.15, 0.34],
      ],
      0.34,
      0.04,
    ),
  );
  spineGeo.rotateY(-Math.PI * 0.5);
  const spineMesh = new THREE.Mesh(spineGeo, mats.amberHull);
  pelvisGroup.add(spineMesh);

  // =========================================================================
  // 2. SMOKED GLASS COCKPIT CANOPY + INTERIOR SEAT / HUD
  // =========================================================================
  const cockpitGroup = new THREE.Group();
  cockpitGroup.position.set(0, 0.44, 0.50);
  cockpitGroup.rotation.x = 0.14;
  pelvisGroup.add(cockpitGroup);

  // Interior dark tub + pilot headrest + glowing HUD visor
  const tubGeo = trackGeo(new THREE.BoxGeometry(0.42, 0.18, 0.72));
  const tubMesh = new THREE.Mesh(tubGeo, mats.cockpitInterior);
  tubMesh.position.set(0, -0.04, 0);
  cockpitGroup.add(tubMesh);

  const seatGeo = trackGeo(new THREE.BoxGeometry(0.24, 0.28, 0.16));
  const seatMesh = new THREE.Mesh(seatGeo, mats.darkFrame);
  seatMesh.position.set(0, 0.08, -0.16);
  seatMesh.rotation.x = -0.22;
  cockpitGroup.add(seatMesh);

  const hudGeo = trackGeo(new THREE.PlaneGeometry(0.24, 0.11));
  const hudMesh = new THREE.Mesh(hudGeo, mats.hudGlow);
  hudMesh.position.set(0, 0.09, 0.24);
  hudMesh.rotation.x = -0.35;
  cockpitGroup.add(hudMesh);

  // Smoked translucent bubble canopy
  const canopyGeo = trackGeo(new THREE.SphereGeometry(0.36, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.58));
  canopyGeo.scale(0.84, 0.72, 1.48);
  const canopyMesh = new THREE.Mesh(canopyGeo, mats.canopyGlass);
  canopyMesh.position.set(0, 0.02, 0.0);
  canopyMesh.renderOrder = 3;
  cockpitGroup.add(canopyMesh);

  // Dark metallic canopy frame bow ribs
  const bowGeo = trackGeo(new THREE.TorusGeometry(0.30, 0.022, 8, 24, Math.PI));
  bowGeo.scale(0.98, 0.85, 1);
  const frontBow = new THREE.Mesh(bowGeo, mats.darkFrame);
  frontBow.position.set(0, 0.02, 0.12);
  cockpitGroup.add(frontBow);

  const midBow = new THREE.Mesh(bowGeo, mats.darkFrame);
  midBow.position.set(0, 0.03, -0.14);
  midBow.scale.set(0.92, 0.92, 1);
  cockpitGroup.add(midBow);

  // =========================================================================
  // 3. FORWARD CHEEK 6-TUBE MICRO-MISSILE / SENSOR BAYS (LEFT & RIGHT)
  // =========================================================================
  const bayBoxGeo = trackGeo(new THREE.BoxGeometry(0.20, 0.17, 0.30));
  const tubeGeo = trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.12, 10));
  tubeGeo.rotateX(Math.PI * 0.5);

  for (const side of [1, -1] as const) {
    const bayGroup = new THREE.Group();
    bayGroup.position.set(side * 0.50, -0.09, 0.50);
    bayGroup.rotation.y = side * 0.14;
    pelvisGroup.add(bayGroup);

    const housing = new THREE.Mesh(bayBoxGeo, mats.darkFrame);
    bayGroup.add(housing);

    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 3; col++) {
        const tube = new THREE.Mesh(tubeGeo, mats.chromePiston);
        tube.position.set(
          (col - 1) * 0.052,
          (row - 0.5) * 0.062,
          0.11,
        );
        bayGroup.add(tube);
      }
    }
  }

  // =========================================================================
  // 4. STEEL-BLUE SIDE SHOULDER COWLINGS ('17' DECAL) + WING THRUSTER PODS
  // =========================================================================
  const turbineRotors: THREE.Object3D[] = [];
  const thrusterGlows: THREE.Mesh[] = [];

  const shoulderGeo = trackGeo(
    createLoftedFuselageGeometry(0.75, -0.82, 18, 20, (u) => {
      const profile = Math.sin(Math.pow(u, 0.65) * Math.PI);
      return {
        halfWidth: 0.14 + 0.38 * profile,
        topY: 0.18 + 0.30 * profile,
        bottomY: -0.18 - 0.18 * profile,
        chineSharpness: 0.65,
      };
    }),
  );

  const pylonLeftGeo = trackGeo(
    createExtrudedWingFin(
      [
        [0.0, 0.14],
        [0.72, 0.04],
        [0.72, -0.12],
        [0.0, -0.10],
      ],
      0.34,
      0.02,
    ),
  );

  const pylonRightGeo = trackGeo(
    createExtrudedWingFin(
      [
        [0.0, -0.10],
        [-0.72, -0.12],
        [-0.72, 0.04],
        [0.0, 0.14],
      ],
      0.34,
      0.02,
    ),
  );

  // Pod outer nacelle with recessed front cowling lip (LatheGeometry)
  const podPoints = [
    new THREE.Vector2(0.18, 0.30),
    new THREE.Vector2(0.22, 0.50),
    new THREE.Vector2(0.26, 0.44),
    new THREE.Vector2(0.28, 0.18),
    new THREE.Vector2(0.27, -0.28),
    new THREE.Vector2(0.22, -0.48),
    new THREE.Vector2(0.17, -0.56),
  ];
  const podHullGeo = trackGeo(new THREE.LatheGeometry(podPoints, 22));
  podHullGeo.rotateX(Math.PI * 0.5);

  const podCavityGeo = trackGeo(new THREE.CylinderGeometry(0.185, 0.16, 0.20, 18));
  podCavityGeo.rotateX(Math.PI * 0.5);

  const podSpikeGeo = trackGeo(new THREE.ConeGeometry(0.065, 0.44, 14));
  podSpikeGeo.rotateX(Math.PI * 0.5);

  const podPinGeo = trackGeo(new THREE.CylinderGeometry(0.014, 0.008, 0.34, 10));
  podPinGeo.rotateX(Math.PI * 0.5);

  const fanBladeGeo = trackGeo(new THREE.BoxGeometry(0.028, 0.15, 0.01));
  const decalPlateGeo = trackGeo(new THREE.BoxGeometry(0.025, 0.32, 0.44));

  for (const side of [1, -1] as const) {
    const flankGroup = new THREE.Group();
    flankGroup.position.set(side * 0.86, 0.06, -0.05);
    pelvisGroup.add(flankGroup);

    const shoulderMesh = new THREE.Mesh(shoulderGeo, mats.blueArmor);
    shoulderMesh.rotation.z = side * -0.18;
    flankGroup.add(shoulderMesh);

    // Side '17' & emblem stencil armor plate tucked flush on outward shoulder flank
    const plateMesh = new THREE.Mesh(decalPlateGeo, mats.blueShoulder17);
    plateMesh.position.set(side * 0.39, 0.04, 0.02);
    plateMesh.rotation.z = side * -0.18;
    flankGroup.add(plateMesh);

    // Forward dark intake grille on shoulder
    const intakeMesh = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.24, 0.16, 0.12)),
      mats.darkVent,
    );
    intakeMesh.position.set(side * 0.04, 0.02, 0.64);
    flankGroup.add(intakeMesh);

    // Outrigger stub wing pylon
    const pylonMesh = new THREE.Mesh(
      side === 1 ? pylonLeftGeo : pylonRightGeo,
      mats.blueArmor,
    );
    pylonMesh.position.set(side * 0.28, -0.06, 0.02);
    pylonMesh.rotation.z = side * -0.22;
    flankGroup.add(pylonMesh);

    // Cylindrical wing-mounted thruster / sensor pod
    const podGroup = new THREE.Group();
    podGroup.position.set(side * 0.96, -0.22, 0.06);
    podGroup.rotation.y = side * -0.04;
    flankGroup.add(podGroup);

    const podHull = new THREE.Mesh(podHullGeo, mats.blueArmor);
    podGroup.add(podHull);

    const podIntake = new THREE.Mesh(podCavityGeo, mats.darkVent);
    podIntake.position.set(0, 0, 0.34);
    podGroup.add(podIntake);

    // Spinning turbine blades recessed inside blue pod lip
    const rotorGroup = new THREE.Group();
    rotorGroup.position.set(0, 0, 0.43);
    for (let b = 0; b < 8; b++) {
      const blade = new THREE.Mesh(fanBladeGeo, mats.chromePiston);
      const angle = (b / 8) * Math.PI * 2;
      blade.position.set(Math.cos(angle) * 0.085, Math.sin(angle) * 0.085, 0);
      blade.rotation.z = angle + 0.35;
      blade.rotation.y = 0.45;
      rotorGroup.add(blade);
    }
    podGroup.add(rotorGroup);
    turbineRotors.push(rotorGroup);

    // Gold-amber conical center core + forward probe needle
    const goldCone = new THREE.Mesh(podSpikeGeo, mats.goldAccent);
    goldCone.position.set(0, 0, 0.50);
    podGroup.add(goldCone);

    const probePin = new THREE.Mesh(podPinGeo, mats.chromePiston);
    probePin.position.set(0, 0, 0.72);
    podGroup.add(probePin);

    // Rear pod exhaust nozzle + subtle core glow
    const rearBell = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.14, 0.18, 0.20, 16)),
      mats.darkFrame,
    );
    rearBell.rotation.x = Math.PI * 0.5;
    rearBell.position.set(0, 0, -0.58);
    podGroup.add(rearBell);

    const podGlow = new THREE.Mesh(
      trackGeo(new THREE.CircleGeometry(0.11, 14)),
      mats.thrusterCore,
    );
    podGlow.rotation.y = Math.PI;
    podGlow.position.set(0, 0, -0.685);
    podGroup.add(podGlow);
    thrusterGlows.push(podGlow);
  }

  // =========================================================================
  // 5. QUAD AERODYNAMIC TAIL FINS + DUAL REAR ANTENNAS + MAIN THRUSTER
  // =========================================================================
  const dorsalFinGeo = trackGeo(
    createExtrudedWingFin(
      [
        [0.0, 0.0],
        [-0.95, 1.56],
        [-1.18, 1.52],
        [-0.58, -0.05],
      ],
      0.055,
      0.015,
    ),
  );
  dorsalFinGeo.rotateY(-Math.PI * 0.5);

  const finTipGeo = trackGeo(
    createExtrudedWingFin(
      [
        [-0.95, 1.56],
        [-1.08, 1.78],
        [-1.24, 1.72],
        [-1.18, 1.52],
      ],
      0.05,
      0.012,
    ),
  );
  finTipGeo.rotateY(-Math.PI * 0.5);

  const horizFinLeftGeo = trackGeo(
    createExtrudedWingFin(
      [
        [0.0, 0.20],
        [1.12, -0.18],
        [1.12, -0.34],
        [0.0, -0.22],
      ],
      0.045,
      0.014,
    ),
  );
  horizFinLeftGeo.rotateX(Math.PI * 0.5);

  const horizFinRightGeo = trackGeo(
    createExtrudedWingFin(
      [
        [0.0, -0.22],
        [-1.12, -0.34],
        [-1.12, -0.18],
        [0.0, 0.20],
      ],
      0.045,
      0.014,
    ),
  );
  horizFinRightGeo.rotateX(Math.PI * 0.5);

  const ventralFinGeo = trackGeo(
    createExtrudedWingFin(
      [
        [0.0, 0.0],
        [-0.78, -0.96],
        [-0.96, -0.92],
        [-0.42, 0.04],
      ],
      0.045,
      0.014,
    ),
  );
  ventralFinGeo.rotateY(-Math.PI * 0.5);

  const antennas: THREE.Object3D[] = [];
  const antennaGeo = trackGeo(new THREE.CylinderGeometry(0.01, 0.018, 0.96, 8));

  for (const side of [1, -1] as const) {
    // Tall swept-up V-tail dorsal fin
    const vFinGroup = new THREE.Group();
    vFinGroup.position.set(side * 0.34, 0.44, -0.82);
    vFinGroup.rotation.z = side * -0.56; // splay outward in V shape (+X for left, -X for right)
    pelvisGroup.add(vFinGroup);

    vFinGroup.add(new THREE.Mesh(dorsalFinGeo, mats.blueArmor));
    vFinGroup.add(new THREE.Mesh(finTipGeo, mats.amberHull));

    // Horizontal mid-wing stabilizer
    const hFin = new THREE.Mesh(
      side === 1 ? horizFinLeftGeo : horizFinRightGeo,
      mats.blueArmor,
    );
    hFin.position.set(side * 0.46, 0.38, -1.02);
    pelvisGroup.add(hFin);

    // Lower swept-down ventral fin behind pods
    const lowFinGroup = new THREE.Group();
    lowFinGroup.position.set(side * 0.98, -0.14, -0.68);
    lowFinGroup.rotation.z = side * 0.58; // splay outward downward
    pelvisGroup.add(lowFinGroup);
    lowFinGroup.add(new THREE.Mesh(ventralFinGeo, mats.blueArmor));

    // Vertical rear whip antenna
    const antPivot = new THREE.Group();
    antPivot.position.set(side * 0.25, 0.68, -0.32);
    const antMesh = new THREE.Mesh(antennaGeo, mats.darkFrame);
    antMesh.position.y = 0.48;
    antPivot.add(antMesh);
    pelvisGroup.add(antPivot);
    antennas.push(antPivot);
  }

  // Rear main engine thruster bell
  const mainNozzleGeo = trackGeo(new THREE.CylinderGeometry(0.26, 0.34, 0.36, 20));
  mainNozzleGeo.rotateX(Math.PI * 0.5);
  const mainNozzle = new THREE.Mesh(mainNozzleGeo, mats.darkFrame);
  mainNozzle.position.set(0, 0.08, -1.56);
  pelvisGroup.add(mainNozzle);

  const mainGlow = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(0.22, 18)),
    mats.thrusterCore,
  );
  mainGlow.rotation.y = Math.PI;
  mainGlow.position.set(0, 0.08, -1.745);
  pelvisGroup.add(mainGlow);
  thrusterGlows.push(mainGlow);

  // =========================================================================
  // 6. VENTRAL UNDERCARRIAGE GIMBAL & CANISTER PAYLOAD POD
  // =========================================================================
  const ventralTurret = new THREE.Group();
  ventralTurret.position.set(0, -0.38, 0.16);
  pelvisGroup.add(ventralTurret);

  const gimbalCollar = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.38, 0.24, 0.42)),
    mats.darkFrame,
  );
  ventralTurret.add(gimbalCollar);

  for (const side of [1, -1] as const) {
    const cheekBlock = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.11, 0.22, 0.28)),
      mats.amberHull,
    );
    cheekBlock.position.set(side * 0.22, -0.06, 0.04);
    ventralTurret.add(cheekBlock);
  }

  const canisterMesh = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.13, 0.11, 0.38, 16)),
    mats.darkFrame,
  );
  canisterMesh.position.set(0, -0.32, 0.02);
  ventralTurret.add(canisterMesh);

  const canisterCap = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.115, 0.115, 0.08, 16)),
    mats.blueArmor,
  );
  canisterCap.position.set(0, -0.49, 0.02);
  ventralTurret.add(canisterCap);

  const rearBellyArm = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.22, 0.16, 0.46)),
    mats.darkFrame,
  );
  rearBellyArm.position.set(0, -0.06, -0.48);
  rearBellyArm.rotation.x = 0.24;
  ventralTurret.add(rearBellyArm);

  // =========================================================================
  // 7. ARTICULATED BIPEDAL STRIDER LEGS (THIGH + KNEE HYDRAULICS + WHITE SHIN + CLAW FOOT)
  // =========================================================================
  const dims = DEFAULT_MECH_DIMENSIONS;

  const thighArmorGeo = trackGeo(
    createExtrudedWingFin(
      [
        [-0.22, 0.12],
        [0.24, 0.14],
        [0.20, -0.76],
        [-0.18, -0.82],
      ],
      0.34,
      0.035,
    ),
  );
  thighArmorGeo.rotateY(-Math.PI * 0.5);

  const shinArmorGeo = trackGeo(
    createExtrudedWingFin(
      [
        [-0.14, 0.04],
        [0.18, 0.06],
        [0.08, -1.20],
        [-0.08, -1.20],
      ],
      0.20,
      0.025,
    ),
  );
  shinArmorGeo.rotateY(-Math.PI * 0.5);

  const buildLeg = (side: 1 | -1): BuiltLegRig => {
    const hipPivot = new THREE.Group();
    hipPivot.rotation.order = 'ZXY'; // roll around Z first, then pitch around X!
    hipPivot.position.set(side * dims.hipOffsetX, dims.hipHeightIdle, dims.hipOffsetZ);
    root.add(hipPivot);

    // Hip drum joint connecting cleanly into shoulder socket
    const hipDrum = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.18, 0.18, 0.36, 16)),
      mats.darkFrame,
    );
    hipDrum.rotation.z = Math.PI * 0.5;
    hipPivot.add(hipDrum);

    // Structural inner thigh spar
    const thighCore = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.18, dims.thighLength, 0.22)),
      mats.darkFrame,
    );
    thighCore.position.set(0, -dims.thighLength * 0.5, 0);
    hipPivot.add(thighCore);

    // Steel-blue sculpted outer thigh armor
    const thighArmor = new THREE.Mesh(thighArmorGeo, mats.blueArmor);
    thighArmor.position.set(side * 0.06, -0.08, 0.02);
    hipPivot.add(thighArmor);

    // Rear chrome hydraulic piston on thigh
    const thighPiston = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.036, 0.036, dims.thighLength * 0.72, 10)),
      mats.chromePiston,
    );
    thighPiston.position.set(0, -dims.thighLength * 0.48, -0.17);
    hipPivot.add(thighPiston);

    // Knee pivot at -thighLength
    const kneePivot = new THREE.Group();
    kneePivot.position.set(0, -dims.thighLength, 0);
    hipPivot.add(kneePivot);

    // Heavy mechanical knee drum & gold pivot cap
    const kneeDrum = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.145, 0.145, 0.32, 16)),
      mats.darkFrame,
    );
    kneeDrum.rotation.z = Math.PI * 0.5;
    kneePivot.add(kneeDrum);

    const kneeCap = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.065, 0.065, 0.35, 12)),
      mats.goldAccent,
    );
    kneeCap.rotation.z = Math.PI * 0.5;
    kneePivot.add(kneeCap);

    // Off-white / cream tapered lower shin armor
    const shinArmor = new THREE.Mesh(shinArmorGeo, mats.creamFairing);
    shinArmor.position.set(0, -0.06, 0.02);
    kneePivot.add(shinArmor);

    // Front twin structural knee-to-shin dark brace & rear piston
    const shinBrace = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.10, dims.shinLength * 0.84, 0.09)),
      mats.darkFrame,
    );
    shinBrace.position.set(0, -dims.shinLength * 0.48, -0.10);
    kneePivot.add(shinBrace);

    const shinPiston = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.026, 0.026, dims.shinLength * 0.76, 10)),
      mats.chromePiston,
    );
    shinPiston.position.set(side * 0.08, -dims.shinLength * 0.46, -0.06);
    kneePivot.add(shinPiston);

    // Ankle pivot at -shinLength
    const anklePivot = new THREE.Group();
    anklePivot.rotation.order = 'ZXY';
    anklePivot.position.set(0, -dims.shinLength, 0);
    kneePivot.add(anklePivot);

    // Ankle clevis
    const ankleClevis = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.075, 0.075, 0.18, 12)),
      mats.darkFrame,
    );
    ankleClevis.rotation.z = Math.PI * 0.5;
    anklePivot.add(ankleClevis);

    // Articulated foot (sole rests cleanly at local y = -dims.ankleHeight)
    const soleY = -dims.ankleHeight;
    const footBody = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.20, 0.07, 0.32)),
      mats.darkFrame,
    );
    footBody.position.set(0, soleY + 0.035, 0.03);
    anklePivot.add(footBody);

    // Twin forward armored toe skids (cream/white)
    for (const toeSide of [1, -1] as const) {
      const toePad = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.085, 0.065, 0.24)),
        mats.creamFairing,
      );
      toePad.position.set(toeSide * 0.085, soleY + 0.0325, 0.18);
      toePad.rotation.y = toeSide * -0.12;
      anklePivot.add(toePad);
    }

    // Rear stabilizing heel spur
    const heelSpur = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.11, 0.06, 0.22)),
      mats.darkFrame,
    );
    heelSpur.position.set(0, soleY + 0.03, -0.16);
    anklePivot.add(heelSpur);

    // Per-foot ground contact shadow disc
    const footShadow = new THREE.Mesh(
      trackGeo(new THREE.CircleGeometry(0.42, 24)),
      mats.footShadow,
    );
    footShadow.rotation.x = -Math.PI * 0.5;
    footShadow.position.set(side * dims.footStanceX, 0.015, dims.footStanceZ);
    footShadow.castShadow = false;
    footShadow.receiveShadow = false;
    root.add(footShadow);

    return {
      hipPivot,
      kneePivot,
      anklePivot,
      footShadow,
    };
  };

  const leftLeg = buildLeg(1);
  const rightLeg = buildLeg(-1);

  // Main under-belly ambient contact shadow
  const bodyShadow = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(2.1, 32)),
    mats.contactShadow,
  );
  bodyShadow.rotation.x = -Math.PI * 0.5;
  bodyShadow.position.set(0, 0.012, 0.05);
  root.add(bodyShadow);

  setShadows(pelvisGroup, true, true);
  setShadows(leftLeg.hipPivot, true, true);
  setShadows(rightLeg.hipPivot, true, true);
  bodyShadow.castShadow = false;
  bodyShadow.receiveShadow = false;

  return {
    root,
    pelvisGroup,
    leftLeg,
    rightLeg,
    bodyShadow,
    turbineRotors,
    thrusterGlows,
    antennas,
    ventralTurret,
    disposeGeometries: () => {
      for (const g of geometries) g.dispose();
    },
  };
}

/**
 * Applies a computed MechPose cleanly onto the BuiltMechRig without allocating objects.
 */
export function applyPoseToMechRig(
  rig: BuiltMechRig,
  pose: MechPose,
  elapsedSec: number,
  speedMultiplier: number,
): void {
  const dims = DEFAULT_MECH_DIMENSIONS;

  rig.pelvisGroup.position.y = dims.hipHeightIdle + pose.bodyBobY;
  rig.pelvisGroup.rotation.set(pose.bodyPitch, pose.bodyYaw, pose.bodyRoll);

  // Slight hip lateral shift matching pelvis weight transfer
  const hipSwayX = -pose.bodyRoll * 0.55;

  const applyLeg = (leg: BuiltLegRig, angles: MechPose['leftLeg'], side: 1 | -1) => {
    leg.hipPivot.position.set(
      side * dims.hipOffsetX + hipSwayX,
      dims.hipHeightIdle + pose.bodyBobY,
      dims.hipOffsetZ,
    );
    leg.hipPivot.rotation.set(angles.hipPitch, 0, angles.hipRoll);
    leg.kneePivot.rotation.set(angles.kneePitch, 0, 0);
    leg.anklePivot.rotation.set(angles.anklePitch, 0, angles.ankleRoll);

    // Position foot contact shadow directly beneath solved ankle on ground Y = 0.015
    leg.footShadow.position.set(angles.solvedAnkle.x, 0.015, angles.solvedAnkle.z);
    const liftFade = Math.max(0.25, 1 - angles.footSoleY * 1.4);
    leg.footShadow.scale.setScalar(liftFade);
  };

  applyLeg(rig.leftLeg, pose.leftLeg, 1);
  applyLeg(rig.rightLeg, pose.rightLeg, -1);

  // Spin intake turbines continuously
  const spin = elapsedSec * (6.5 + 4.0 * speedMultiplier);
  for (const rotor of rig.turbineRotors) {
    rotor.rotation.z = spin;
  }

  // Subtle antenna mechanical micro-flex during stride
  for (let i = 0; i < rig.antennas.length; i++) {
    const sign = i === 0 ? 1 : -1;
    rig.antennas[i].rotation.x =
      -0.06 - pose.bodyPitch * 0.6 + Math.sin(elapsedSec * 7.5 + sign) * 0.025;
  }

  // Ventral turret micro-stabilization counter-pitch
  rig.ventralTurret.rotation.x = -pose.bodyPitch * 0.55;
}
