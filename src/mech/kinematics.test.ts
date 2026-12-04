import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeMechPose,
  DEFAULT_MECH_DIMENSIONS,
  evaluateFootTrajectory,
  solveTwoBoneLegIK,
  wrapUnitPhase,
} from './kinematics';

test('wrapUnitPhase normalizes negative and >1 phases into [0, 1)', () => {
  assert.equal(wrapUnitPhase(0), 0);
  assert.ok(Math.abs(wrapUnitPhase(1.25) - 0.25) < 1e-9);
  assert.ok(Math.abs(wrapUnitPhase(-0.25) - 0.75) < 1e-9);
});

test('evaluateFootTrajectory keeps foot grounded during stance and lifts during swing', () => {
  // Stance phase (0.0 to 0.52)
  for (const p of [0.0, 0.15, 0.3, 0.5]) {
    const res = evaluateFootTrajectory(p, 1.2, 0.35);
    assert.equal(res.isPlanted, true);
    assert.equal(res.yLift, 0);
  }

  // Swing apex (~0.74)
  const apex = evaluateFootTrajectory(0.74, 1.2, 0.35);
  assert.equal(apex.isPlanted, false);
  assert.ok(apex.yLift > 0.3, `Expected lift > 0.3 at apex, got ${apex.yLift}`);
});

test('solveTwoBoneLegIK reproduces exact target ankle position within tolerance', () => {
  const dims = DEFAULT_MECH_DIMENSIONS;
  const target = { x: dims.footStanceX, y: dims.ankleHeight, z: 0.25 };
  const hip = { x: dims.hipOffsetX, y: dims.hipHeightIdle, z: dims.hipOffsetZ };

  const leg = solveTwoBoneLegIK({
    side: 1,
    hipPos: hip,
    ankleTarget: target,
    thighLength: dims.thighLength,
    shinLength: dims.shinLength,
    desiredFootPitch: 0,
    footSoleY: 0,
    isPlanted: true,
  });

  assert.ok(Math.abs(leg.solvedAnkle.x - target.x) < 1e-3);
  assert.ok(Math.abs(leg.solvedAnkle.y - target.y) < 1e-3);
  assert.ok(Math.abs(leg.solvedAnkle.z - target.z) < 1e-3);
  assert.ok(leg.kneePitch > 0.1, 'Forward-knee bend should produce positive kneePitch');
});

test('computeMechPose maintains grounded feet across full walk cycle with zero ground penetration', () => {
  for (let i = 0; i < 40; i++) {
    const phase = i / 40;
    const pose = computeMechPose({
      cyclePhase: phase,
      walkBlend: 1,
      speedMultiplier: 1,
    });

    assert.ok(pose.leftLeg.footSoleY >= 0);
    assert.ok(pose.rightLeg.footSoleY >= 0);
    assert.ok(
      pose.leftLeg.isPlanted || pose.rightLeg.isPlanted,
      `At least one foot should be planted or near transition at phase ${phase}`,
    );

    const minSole = Math.min(pose.leftLeg.footSoleY, pose.rightLeg.footSoleY);
    assert.ok(minSole < 0.05, `Both feet lifted too high simultaneously at phase ${phase}`);
  }
});

test('computeMechPose settles into symmetric wide-stance idle pose when walkBlend is 0', () => {
  const pose = computeMechPose({
    cyclePhase: 0.37,
    walkBlend: 0,
    speedMultiplier: 1,
  });

  assert.equal(pose.groundSpeed, 0);
  assert.equal(pose.leftLeg.footSoleY, 0);
  assert.equal(pose.rightLeg.footSoleY, 0);
  assert.ok(Math.abs(pose.leftLeg.hipRoll + pose.rightLeg.hipRoll) < 1e-4);
  assert.ok(Math.abs(pose.leftLeg.hipPitch - pose.rightLeg.hipPitch) < 1e-4);
});
