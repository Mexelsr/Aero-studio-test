export type WalkMode = 'patrol' | 'manual' | 'idle';

export type CameraPresetId = 'hero' | 'side' | 'front' | 'rear' | 'low';

export interface MechDimensions {
  hipOffsetX: number;
  hipOffsetZ: number;
  hipHeightIdle: number;
  footStanceX: number;
  footStanceZ: number;
  thighLength: number;
  shinLength: number;
  ankleHeight: number;
}

export const DEFAULT_MECH_DIMENSIONS: MechDimensions = {
  hipOffsetX: 0.74,
  hipOffsetZ: -0.02,
  hipHeightIdle: 2.26,
  footStanceX: 1.44,
  footStanceZ: 0.22,
  thighLength: 1.18,
  shinLength: 1.32,
  ankleHeight: 0.14,
};

export interface LegAngles {
  /** Hip pitch around local X axis (positive swings thigh forward/+Z) */
  hipPitch: number;
  /** Hip roll around local Z axis (splays leg outward from centerline) */
  hipRoll: number;
  /** Knee pitch around local X axis (negative folds shin backward relative to thigh) */
  kneePitch: number;
  /** Ankle pitch around local X axis to keep foot level or pitched on heel/toe */
  anklePitch: number;
  /** Ankle roll around local Z axis to keep foot sole flat on ground */
  ankleRoll: number;
  /** World-space ankle position solved by IK (for verification & foot grounding) */
  solvedAnkle: { x: number; y: number; z: number };
  /** Foot sole height above ground (0 when planted) */
  footSoleY: number;
  /** True when foot is in stance phase on the ground */
  isPlanted: boolean;
}

export interface MechPose {
  /** Pelvis / torso vertical offset from hipHeightIdle */
  bodyBobY: number;
  /** Torso pitch (leaning forward slightly when walking fast) */
  bodyPitch: number;
  /** Torso roll (subtle weight shift toward planted foot) */
  bodyRoll: number;
  /** Torso yaw counter-twist */
  bodyYaw: number;
  /** Left (+X) leg joint angles */
  leftLeg: LegAngles;
  /** Right (-X) leg joint angles */
  rightLeg: LegAngles;
  /** Ground travel speed in meters/second for current gait */
  groundSpeed: number;
  /** Normalized stride phase [0, 1) */
  phase: number;
}

export interface GaitInput {
  /** Continuous stride cycle phase (can be any real number, wrapped to [0, 1)) */
  cyclePhase: number;
  /** Blend factor from idle (0) to full stride (1) */
  walkBlend: number;
  /** Speed multiplier (e.g., 0.6 slow march, 1.0 standard, 1.5 recon pace) */
  speedMultiplier: number;
  /** Optional turning yaw rate (-1..1) for subtle banking during manual steering */
  turnRate?: number;
  /** Mech dimensions */
  dims?: MechDimensions;
}

/**
 * Wraps any real number into [0, 1).
 */
export function wrapUnitPhase(value: number): number {
  const mod = value % 1;
  return mod < 0 ? mod + 1 : mod;
}

/**
 * Smoothstep interpolation between 0 and 1.
 */
export function smoothstep01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

/**
 * Computes foot target offset (Z, Y) and foot pitch for a normalized leg phase [0, 1).
 * - [0.0, 0.52): Stance phase — foot stays planted on ground (Y = 0), sweeping linearly from +halfStride to -halfStride.
 * - [0.52, 1.0): Swing phase — foot lifts in a smooth arc and swings forward from -halfStride to +halfStride.
 */
export function evaluateFootTrajectory(
  legPhase: number,
  strideLength: number,
  liftHeight: number,
): { zOffset: number; yLift: number; footPitch: number; isPlanted: boolean } {
  const p = wrapUnitPhase(legPhase);
  const stanceEnd = 0.52;
  const halfStride = strideLength * 0.5;

  if (p < stanceEnd) {
    const u = p / stanceEnd;
    // Linear backward sweep relative to pelvis guarantees zero foot skating when groundSpeed matches
    const zOffset = halfStride - u * strideLength;
    // Subtle heel-roll at very start and toe-roll at very end of stance
    let footPitch = 0;
    if (u < 0.14) {
      footPitch = -0.14 * (1 - u / 0.14);
    } else if (u > 0.84) {
      footPitch = 0.22 * ((u - 0.84) / 0.16);
    }
    return { zOffset, yLift: 0, footPitch, isPlanted: true };
  }

  const s = (p - stanceEnd) / (1 - stanceEnd);
  // Smooth S-curve forward swing in Z
  const swingZ = smoothstep01(s);
  const zOffset = -halfStride + swingZ * strideLength;

  // Bell-shaped foot lift curve (clear of ground, peaking around s = 0.45)
  const arc = Math.sin(Math.PI * Math.pow(s, 0.88));
  const yLift = liftHeight * Math.max(0, arc);

  // Toe-down at lift-off transitioning to heel-up before strike
  const footPitch = 0.22 * Math.cos(Math.PI * s);

  return { zOffset, yLift, footPitch, isPlanted: false };
}

/**
 * Analytical 2-bone IK solver for one leg in mech-local space.
 * Coordinate convention:
 * - +X: mech left, +Y: up, +Z: forward.
 * - When hipPitch = 0, hipRoll = 0, kneePitch = 0: leg points straight down (-Y).
 * - Positive hipPitch rotates leg forward (+Z) around +X axis? Wait:
 *   In right-handed coords, rotating (0, -1, 0) around +X by +theta gives:
 *   y' = -cos(theta), z' = -sin(theta) -> that swings BACKWARD (-Z)!
 *   Therefore, to swing (0, -1, 0) FORWARD (+Z), rotation around X must be NEGATIVE!
 *   Let's verify: Ry = y*cos(rx) - z*sin(rx), Rz = y*sin(rx) + z*cos(rx).
 *   For v = (0, -1, 0): y' = -cos(rx), z' = -sin(rx).
 *   So if rx < 0 (say -0.5 rad), z' = -sin(-0.5) = +0.479 (+Z, forward!).
 *   We return Three.js Euler X rotations directly using this exact right-handed convention:
 *   - hipPitch (rotation.x): negative swings thigh forward (+Z).
 *   - kneePitch (rotation.x): positive bends shin backward (-Z) relative to thigh.
 */
export function solveTwoBoneLegIK(params: {
  side: 1 | -1; // +1 = left (+X), -1 = right (-X)
  hipPos: { x: number; y: number; z: number };
  ankleTarget: { x: number; y: number; z: number };
  thighLength: number;
  shinLength: number;
  desiredFootPitch: number;
  footSoleY: number;
  isPlanted: boolean;
}): LegAngles {
  const {
    side,
    hipPos,
    ankleTarget,
    thighLength: L1,
    shinLength: L2,
    desiredFootPitch,
    footSoleY,
    isPlanted,
  } = params;

  const dx = ankleTarget.x - hipPos.x;
  const dy = ankleTarget.y - hipPos.y;
  const dz = ankleTarget.z - hipPos.z;

  // Splay in the X-Y plane: rotate around Z axis so local -Y tilts toward side * +X.
  // Rotating (0, -1, 0) around +Z by rz: x' = -(-1)*sin(rz) = sin(rz), y' = -cos(rz).
  // So positive rz tilts the leg toward +X (left), negative rz tilts toward -X (right)!
  const planarYDist = Math.hypot(dx, dy);
  const hipRoll = Math.atan2(dx, -dy);

  // Distance in the leg's splay-adjusted sagittal plane (along local down & Z)
  const rawDist = Math.hypot(planarYDist, dz);
  const minDist = Math.abs(L1 - L2) + 0.04;
  const maxDist = L1 + L2 - 0.02;
  const d = Math.max(minDist, Math.min(maxDist, rawDist));

  // Angle of target vector from local -Y toward +Z
  const alpha = Math.atan2(dz, planarYDist);

  // Law of cosines for triangle (L1, L2, d)
  const cosHipOffset = Math.max(
    -1,
    Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d)),
  );
  const hipOffset = Math.acos(cosHipOffset);

  const cosKneeInterior = Math.max(
    -1,
    Math.min(1, (L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2)),
  );
  const kneeInterior = Math.acos(cosKneeInterior);

  // Forward-knee configuration:
  // Thigh angles forward (+Z) by (alpha + hipOffset), which in Three.js rotation.x is NEGATIVE.
  const thighForwardAngle = alpha + hipOffset;
  const hipPitch = -thighForwardAngle;

  // Knee bends backward relative to thigh by (PI - kneeInterior), which in Three.js rotation.x is POSITIVE.
  const kneePitch = Math.PI - kneeInterior;

  // Keep foot aligned to desiredFootPitch in world pitch
  const anklePitch = -(hipPitch + kneePitch) + desiredFootPitch;
  // Counter-rotate ankle roll so foot sole stays horizontal on ground
  const ankleRoll = -hipRoll * (isPlanted ? 1.0 : 0.65);

  // Forward kinematics check (exact rotation order: Z roll at hip, then X pitch in leg plane)
  // Wait: if hip group uses rotation.z = hipRoll and rotation.x = hipPitch in 'ZXY' order:
  // First X pitch rotates (0, -L1, 0) -> (0, -L1*cos(hipPitch), -L1*sin(hipPitch))
  // Then Z roll rotates x' = -y*sin(hipRoll), y' = y*cos(hipRoll), z' = z
  const kneeLocalY = -L1 * Math.cos(hipPitch);
  const kneeLocalZ = -L1 * Math.sin(hipPitch);

  const totalLegPitch = hipPitch + kneePitch;
  const ankleInLegPlaneY = kneeLocalY - L2 * Math.cos(totalLegPitch);
  const ankleInLegPlaneZ = kneeLocalZ - L2 * Math.sin(totalLegPitch);

  const solvedAnkle = {
    x: hipPos.x - ankleInLegPlaneY * Math.sin(hipRoll),
    y: hipPos.y + ankleInLegPlaneY * Math.cos(hipRoll),
    z: hipPos.z + ankleInLegPlaneZ,
  };

  // Sanity guard for side parameter usage (unused directly because dx encodes sign)
  void side;

  return {
    hipPitch,
    hipRoll,
    kneePitch,
    anklePitch,
    ankleRoll,
    solvedAnkle,
    footSoleY,
    isPlanted,
  };
}

/**
 * Computes the complete articulated pose of the AERO-17 Strider for a given gait state.
 */
export function computeMechPose(input: GaitInput): MechPose {
  const dims = input.dims ?? DEFAULT_MECH_DIMENSIONS;
  const blend = Math.max(0, Math.min(1, input.walkBlend));
  const speedMult = Math.max(0.2, Math.min(2.2, input.speedMultiplier));
  const turnRate = Math.max(-1, Math.min(1, input.turnRate ?? 0));
  const phase = wrapUnitPhase(input.cyclePhase);

  const strideLength = (1.12 + 0.25 * (speedMult - 1)) * blend;
  const liftHeight = (0.34 + 0.06 * (speedMult - 1)) * blend;

  // Cycle frequency in Hz -> ground speed = strideLength / (stanceEnd * cyclePeriod)
  // Using base cycle frequency 0.85 Hz * speedMult:
  const cycleHz = 0.82 * speedMult;
  const groundSpeed = blend > 0.01 ? (strideLength / 0.52) * cycleHz : 0;

  const leftTraj = evaluateFootTrajectory(phase, strideLength, liftHeight);
  const rightTraj = evaluateFootTrajectory(phase + 0.5, strideLength, liftHeight);

  // Torso bob: dips slightly at double support / heel strike, rises slightly at mid-stance
  const doubleCycle = Math.sin(phase * Math.PI * 4 - Math.PI * 0.5);
  const bodyBobY =
    blend * (0.045 * doubleCycle - 0.025) +
    (1 - blend) * Math.sin(phase * Math.PI * 2) * 0.012; // subtle idle hydraulic breathing

  // Weight shift roll toward the planted leg
  const weightShift = Math.sin(phase * Math.PI * 2);
  const bodyRoll = blend * (0.032 * weightShift) + turnRate * 0.075;
  const bodyPitch = blend * (0.045 + 0.02 * speedMult) + blend * 0.018 * Math.cos(phase * Math.PI * 4);
  const bodyYaw = blend * (-0.04 * weightShift);

  const currentHipY = dims.hipHeightIdle + bodyBobY;

  // Subtle lateral hip sway when shifting weight onto planted foot
  const hipSwayX = blend * (-0.045 * weightShift);

  const leftHipPos = {
    x: dims.hipOffsetX + hipSwayX,
    y: currentHipY,
    z: dims.hipOffsetZ,
  };
  const rightHipPos = {
    x: -dims.hipOffsetX + hipSwayX,
    y: currentHipY,
    z: dims.hipOffsetZ,
  };

  // Clamp foot sole >= 0 (never penetrate ground)
  const leftSoleY = Math.max(0, leftTraj.yLift);
  const rightSoleY = Math.max(0, rightTraj.yLift);

  const leftAnkleTarget = {
    x: dims.footStanceX,
    y: dims.ankleHeight + leftSoleY,
    z: dims.footStanceZ + leftTraj.zOffset,
  };
  const rightAnkleTarget = {
    x: -dims.footStanceX,
    y: dims.ankleHeight + rightSoleY,
    z: dims.footStanceZ + rightTraj.zOffset,
  };

  const leftLeg = solveTwoBoneLegIK({
    side: 1,
    hipPos: leftHipPos,
    ankleTarget: leftAnkleTarget,
    thighLength: dims.thighLength,
    shinLength: dims.shinLength,
    desiredFootPitch: leftTraj.footPitch * blend,
    footSoleY: leftSoleY,
    isPlanted: leftTraj.isPlanted,
  });

  const rightLeg = solveTwoBoneLegIK({
    side: -1,
    hipPos: rightHipPos,
    ankleTarget: rightAnkleTarget,
    thighLength: dims.thighLength,
    shinLength: dims.shinLength,
    desiredFootPitch: rightTraj.footPitch * blend,
    footSoleY: rightSoleY,
    isPlanted: rightTraj.isPlanted,
  });

  return {
    bodyBobY,
    bodyPitch,
    bodyRoll,
    bodyYaw,
    leftLeg,
    rightLeg,
    groundSpeed,
    phase,
  };
}
