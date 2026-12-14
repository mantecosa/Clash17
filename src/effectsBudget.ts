export interface EffectsLoadSnapshot {
  dtSec: number;
  activeUnits: number;
  activeZones?: number;
  activeProjectiles?: number;
  activeParticles?: number;
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

/**
 * Adaptive global VFX quality budget controller.
 * Smoothly scales secondary/decorative particle density, emission cadence,
 * and per-target stacked hit effects as combat load or frame time rises,
 * while preserving character models, animations, and core ability signifiers.
 */
export class EffectsQualityBudget {
  private smoothedDt = 1 / 60;
  private loadRatio = 0;
  private targetFxLastTime = new Map<string | number, number>();
  private pruneCounter = 0;

  public reset(): void {
    this.smoothedDt = 1 / 60;
    this.loadRatio = 0;
    this.targetFxLastTime.clear();
    this.pruneCounter = 0;
  }

  public update(snapshot: EffectsLoadSnapshot): number {
    const dt = Number.isFinite(snapshot.dtSec) ? Math.max(0.004, Math.min(0.1, snapshot.dtSec)) : 1 / 60;
    this.smoothedDt = this.smoothedDt * 0.88 + dt * 0.12;

    // Frame-time pressure: 19ms (~52fps) starts gentle scaling, 35ms (~28fps) reaches max pressure
    const framePressure = clamp01((this.smoothedDt - 0.019) / 0.016);

    const units = Math.max(0, snapshot.activeUnits || 0);
    const zones = Math.max(0, snapshot.activeZones || 0);
    const projectiles = Math.max(0, snapshot.activeProjectiles || 0);
    const particles = Math.max(0, snapshot.activeParticles || 0);

    // Combat entity density pressure
    const unitPressure = clamp01((units - 14) / 28);
    const zonePressure = clamp01((zones - 1) / 3.5);
    const projPressure = clamp01((projectiles - 10) / 26);
    const particlePressure = clamp01((particles - 80) / 210);

    const combatPressure = clamp01(
      unitPressure * 0.45 +
      particlePressure * 0.30 +
      zonePressure * 0.15 +
      projPressure * 0.10
    );

    const targetLoad = clamp01(Math.max(framePressure, combatPressure * 0.92));

    // Smooth hysteresis: react reasonably fast to spikes, recover gradually to avoid flicker
    const alpha = targetLoad > this.loadRatio
      ? Math.min(0.32, Math.max(0.04, dt * 3.2))
      : Math.min(0.18, Math.max(0.02, dt * 1.1));
    this.loadRatio = clamp01(this.loadRatio + (targetLoad - this.loadRatio) * alpha);

    return this.getQualityScale();
  }

  /** Returns normalized combat/frame load in [0, 1]. */
  public getLoadRatio(): number {
    return this.loadRatio;
  }

  /**
   * Primary scalar in [0.22, 1.0] for decorative bursts, sparks, and secondary particles.
   * Never drops to 0 so core ability readability remains intact.
   */
  public getQualityScale(): number {
    return 1.0 - this.loadRatio * 0.78;
  }

  /** Multiplier in [1.0, 3.2] applied to continuous trail / zone particle intervals. */
  public getTrailIntervalMultiplier(): number {
    return 1.0 + this.loadRatio * 2.2;
  }

  /** Pool cap multiplier in [0.32, 1.0] for decorative particle pools. */
  public getParticleCapScale(): number {
    return 1.0 - this.loadRatio * 0.68;
  }

  /** Cooldown multiplier in [1.0, 3.2] for repetitive effects on the same target. */
  public getTargetCooldownMultiplier(): number {
    return 1.0 + this.loadRatio * 2.2;
  }

  /** Whether purely decorative transient point-light flashes should be allocated. */
  public allowDecorativePointLight(): boolean {
    return this.loadRatio < 0.48;
  }

  /**
   * Scales a decorative particle count smoothly while guaranteeing at least
   * `minEssential` particles when `baseCount > 0`.
   */
  public scaleCount(baseCount: number, minEssential = 1): number {
    if (baseCount <= 0) return 0;
    const scaled = Math.round(baseCount * this.getQualityScale());
    return Math.max(Math.min(baseCount, minEssential), Math.min(baseCount, scaled));
  }

  /**
   * Throttles repetitive decorative effects stacking on the same target.
   * Essential damage/heal numbers are unaffected; this gates redundant sparks/flashes.
   */
  public canEmitTargetFx(
    targetKey: string | number,
    nowSec: number,
    baseCooldownSec = 0.085
  ): boolean {
    const effectiveCooldown = baseCooldownSec * this.getTargetCooldownMultiplier();
    const prev = this.targetFxLastTime.get(targetKey);
    if (prev !== undefined && nowSec - prev < effectiveCooldown) {
      return false;
    }
    this.targetFxLastTime.set(targetKey, nowSec);

    this.pruneCounter++;
    if (this.pruneCounter >= 64 && this.targetFxLastTime.size > 48) {
      this.pruneCounter = 0;
      const cutoff = nowSec - 4.0;
      for (const [k, t] of this.targetFxLastTime.entries()) {
        if (t < cutoff) this.targetFxLastTime.delete(k);
      }
    }
    return true;
  }
}
