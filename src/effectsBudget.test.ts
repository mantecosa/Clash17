import test from 'node:test';
import assert from 'node:assert/strict';
import { EffectsQualityBudget } from './effectsBudget';

test('EffectsQualityBudget stays at full quality when idle and scales smoothly under load', () => {
  const budget = new EffectsQualityBudget();
  assert.equal(budget.getQualityScale(), 1);
  assert.equal(budget.scaleCount(12, 2), 12);

  // Simulate light combat (8 units, 60fps) -> remains near full quality
  for (let i = 0; i < 10; i++) {
    budget.update({ dtSec: 1 / 60, activeUnits: 8, activeZones: 0, activeProjectiles: 2, activeParticles: 20 });
  }
  assert.ok(budget.getQualityScale() > 0.95);

  // Simulate heavy combat & frame time spike (36 units, 3 zones, 32ms frames)
  const samples: number[] = [];
  for (let i = 0; i < 40; i++) {
    samples.push(
      budget.update({
        dtSec: 0.032,
        activeUnits: 36,
        activeZones: 3,
        activeProjectiles: 24,
        activeParticles: 240
      })
    );
  }

  const finalScale = samples[samples.length - 1];
  // Progressive reduction (no single-frame cliff drop)
  assert.ok(samples[0] > 0.75, 'first heavy frame should step down gradually');
  assert.ok(finalScale < 0.55 && finalScale >= 0.22, `expected degraded scale in [0.22, 0.55), got ${finalScale}`);
  assert.ok(budget.scaleCount(12, 3) >= 3 && budget.scaleCount(12, 3) <= 7);
  assert.ok(budget.getTrailIntervalMultiplier() > 1.8);
  assert.equal(budget.allowDecorativePointLight(), false);

  // Recovery back to 60fps idle should smoothly return toward 1.0
  for (let i = 0; i < 120; i++) {
    budget.update({ dtSec: 1 / 60, activeUnits: 4, activeZones: 0, activeProjectiles: 0, activeParticles: 10 });
  }
  assert.ok(budget.getQualityScale() > 0.88);
});

test('EffectsQualityBudget throttles repetitive per-target effects progressively', () => {
  const budget = new EffectsQualityBudget();
  assert.equal(budget.canEmitTargetFx('u1', 1.0, 0.1), true);
  assert.equal(budget.canEmitTargetFx('u1', 1.05, 0.1), false);
  assert.equal(budget.canEmitTargetFx('u1', 1.11, 0.1), true);
  // Different target is independent
  assert.equal(budget.canEmitTargetFx('u2', 1.05, 0.1), true);

  // Push load up -> cooldown stretches beyond 0.11s
  for (let i = 0; i < 45; i++) {
    budget.update({ dtSec: 0.034, activeUnits: 40, activeZones: 3, activeProjectiles: 20, activeParticles: 260 });
  }
  assert.equal(budget.canEmitTargetFx('u3', 5.0, 0.1), true);
  assert.equal(budget.canEmitTargetFx('u3', 5.15, 0.1), false);
  assert.equal(budget.canEmitTargetFx('u3', 5.4, 0.1), true);
});
