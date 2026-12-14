export type TeamSide = 'blue' | 'red';

export interface IllusionistMirageConfig {
  cooldownSec: number;
  castWindupSec: number;
  searchRadiusPx: number;
  illusionDurationSec: number;
  illusionHpRatio: number;
  illusionMaxHpCap: number;
  illusionMinHp: number;
}

export const ILLUSIONIST_MIRAGE_CONFIG: IllusionistMirageConfig = {
  cooldownSec: 7.2,
  castWindupSec: 0.42,
  searchRadiusPx: 145,
  illusionDurationSec: 6.5,
  illusionHpRatio: 0.48,
  illusionMaxHpCap: 620,
  illusionMinHp: 130
};

export interface PuppeteerControlConfig {
  cooldownSec: number;
  castWindupSec: number;
  castRangePx: number;
  leashRangePx: number;
  controlDurationSec: number;
  immunityCooldownSec: number;
  controlledAttackSpeedMult: number;
  controlledMoveSpeedMult: number;
}

export const PUPPETEER_CONTROL_CONFIG: PuppeteerControlConfig = {
  cooldownSec: 7.6,
  castWindupSec: 0.44,
  castRangePx: 132,
  leashRangePx: 185,
  controlDurationSec: 2.5,
  immunityCooldownSec: 4.2,
  controlledAttackSpeedMult: 0.92,
  controlledMoveSpeedMult: 0.94
};

export interface UnitRuleView {
  id: number;
  cardId: string;
  team: TeamSide;
  x: number;
  y: number;
  radius: number;
  hp: number;
  maxHp: number;
  damage?: number;
  hitSpeed?: number;
  range?: number;
  speed?: number;
  isAir?: boolean;
  isGolemite?: boolean;
  isBuilding?: boolean;
  dropLanded?: boolean;
  isDying?: boolean;
  stunned?: boolean;
  frozen?: boolean;
  isIllusion?: boolean;
  illusionSourceId?: number | null;
  illusionRemainingSec?: number;
  puppetControlled?: boolean;
  puppetControllerId?: number | null;
  puppetTeam?: TeamSide | null;
  puppetRemainingSec?: number;
  puppetImmunityUntil?: number;
  puppetTargetId?: number | null;
  targetId?: number | null;
}

export function getEffectiveTeam(unit: Pick<UnitRuleView, 'team' | 'puppetControlled' | 'puppetTeam' | 'puppetRemainingSec'>): TeamSide {
  if (unit.puppetControlled && unit.puppetTeam && (unit.puppetRemainingSec ?? 0) > 0) {
    return unit.puppetTeam;
  }
  return unit.team;
}

export function isValidIllusionTemplate<T extends UnitRuleView>(
  caster: UnitRuleView,
  candidate: T,
  config: IllusionistMirageConfig = ILLUSIONIST_MIRAGE_CONFIG
): boolean {
  if (!candidate || candidate.id === caster.id) return false;
  if (candidate.hp <= 0 || candidate.isDying || candidate.dropLanded === false) return false;
  if (candidate.isIllusion || candidate.isBuilding || candidate.puppetControlled) return false;
  if (getEffectiveTeam(candidate) !== getEffectiveTeam(caster)) return false;
  const dist = Math.hypot(candidate.x - caster.x, candidate.y - caster.y);
  return dist <= config.searchRadiusPx;
}

export function selectIllusionTemplateAlly<T extends UnitRuleView>(
  caster: UnitRuleView,
  candidates: readonly T[],
  config: IllusionistMirageConfig = ILLUSIONIST_MIRAGE_CONFIG
): T | null {
  let best: T | null = null;
  let bestScore = -Infinity;

  for (const c of candidates) {
    if (!isValidIllusionTemplate(caster, c, config)) continue;
    const dist = Math.hypot(c.x - caster.x, c.y - caster.y);
    // Prefer sturdy non-illusionist frontline allies close to the Illusionist
    const nonSelfPenalty = c.cardId === 'illusionist' ? -120 : 0;
    const hpScore = Math.min(800, c.maxHp) * 0.25;
    const score = hpScore - dist * 0.65 + nonSelfPenalty;
    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return best;
}

export interface MirageStatOverrides {
  hp: number;
  maxHp: number;
  damage: number;
  isIllusion: true;
  illusionSourceId: number;
  illusionTemplateCardId: string;
  illusionRemainingSec: number;
  illusionMaxSec: number;
  spawnX: number;
  spawnY: number;
}

export function buildIllusionSpawnOverrides(
  templateUnit: UnitRuleView,
  caster: UnitRuleView,
  arenaW = 360,
  arenaH = 640,
  lateralSign: 1 | -1 = 1,
  config: IllusionistMirageConfig = ILLUSIONIST_MIRAGE_CONFIG
): MirageStatOverrides {
  const scaledHp = Math.round(templateUnit.maxHp * config.illusionHpRatio);
  const maxHp = Math.max(config.illusionMinHp, Math.min(config.illusionMaxHpCap, scaledHp));
  const offsetDist = Math.max(18, templateUnit.radius * 1.9);
  const rawX = templateUnit.x + lateralSign * offsetDist;
  const rawY = templateUnit.y + (caster.team === 'blue' ? -6 : 6);
  const margin = Math.max(16, templateUnit.radius + 8);
  const spawnX = Math.max(margin, Math.min(arenaW - margin, rawX));
  const spawnY = Math.max(margin + 36, Math.min(arenaH - margin - 36, rawY));

  return {
    hp: maxHp,
    maxHp,
    damage: 0,
    isIllusion: true,
    illusionSourceId: caster.id,
    illusionTemplateCardId: templateUnit.cardId,
    illusionRemainingSec: config.illusionDurationSec,
    illusionMaxSec: config.illusionDurationSec,
    spawnX,
    spawnY
  };
}

export function isIllusionZeroDamage(unit: Pick<UnitRuleView, 'isIllusion'> | null | undefined): boolean {
  return Boolean(unit?.isIllusion);
}

export function canPuppetControl<T extends UnitRuleView>(
  caster: UnitRuleView,
  target: T,
  simTime: number,
  config: PuppeteerControlConfig = PUPPETEER_CONTROL_CONFIG
): boolean {
  if (!caster || !target || caster.id === target.id) return false;
  if (caster.hp <= 0 || caster.isDying || caster.dropLanded === false) return false;
  if (caster.stunned || caster.frozen || caster.puppetControlled || caster.isIllusion) return false;
  if (caster.puppetTargetId !== null && caster.puppetTargetId !== undefined) return false;

  if (target.hp <= 0 || target.isDying || target.dropLanded === false) return false;
  if (target.isBuilding || target.isIllusion || target.puppetControlled) return false;
  if (target.frozen || target.stunned) return false;
  if ((target.puppetImmunityUntil ?? -999) > simTime) return false;
  if (getEffectiveTeam(target) === getEffectiveTeam(caster)) return false;

  const dist = Math.hypot(target.x - caster.x, target.y - caster.y);
  return dist <= config.castRangePx;
}

export function selectPuppetTarget<T extends UnitRuleView>(
  caster: UnitRuleView,
  candidates: readonly T[],
  simTime: number,
  config: PuppeteerControlConfig = PUPPETEER_CONTROL_CONFIG
): T | null {
  let best: T | null = null;
  let bestScore = -Infinity;

  for (const c of candidates) {
    if (!canPuppetControl(caster, c, simTime, config)) continue;
    const dist = Math.hypot(c.x - caster.x, c.y - caster.y);
    const dps = (c.damage || 40) / Math.max(0.45, c.hitSpeed || 1.1);
    const valueScore = dps * 1.35 + Math.min(900, c.maxHp) * 0.16;
    const score = valueScore - dist * 0.72;
    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return best;
}

export function applyPuppetControl(
  caster: UnitRuleView,
  target: UnitRuleView,
  config: PuppeteerControlConfig = PUPPETEER_CONTROL_CONFIG
): void {
  const newTeam = getEffectiveTeam(caster);
  target.puppetControlled = true;
  target.puppetControllerId = caster.id;
  target.puppetTeam = newTeam;
  target.puppetRemainingSec = config.controlDurationSec;
  target.targetId = null;
  caster.puppetTargetId = target.id;
}

export type PuppetBreakReason =
  | 'expired'
  | 'controller_dead'
  | 'target_dead'
  | 'controller_disabled'
  | 'leash_broken';

export function shouldBreakPuppetControl(
  controller: UnitRuleView | null | undefined,
  target: UnitRuleView | null | undefined,
  config: PuppeteerControlConfig = PUPPETEER_CONTROL_CONFIG
): PuppetBreakReason | null {
  if (!target || target.hp <= 0 || target.isDying) return 'target_dead';
  if (!target.puppetControlled || (target.puppetRemainingSec ?? 0) <= 0) return 'expired';
  if (!controller || controller.hp <= 0 || controller.isDying) return 'controller_dead';
  if (controller.stunned || controller.frozen || controller.puppetControlled) return 'controller_disabled';
  const dist = Math.hypot(target.x - controller.x, target.y - controller.y);
  if (dist > config.leashRangePx) return 'leash_broken';
  return null;
}

export function releasePuppetControl(
  controller: UnitRuleView | null | undefined,
  target: UnitRuleView | null | undefined,
  simTime: number,
  config: PuppeteerControlConfig = PUPPETEER_CONTROL_CONFIG
): void {
  if (target) {
    target.puppetControlled = false;
    target.puppetControllerId = null;
    target.puppetTeam = null;
    target.puppetRemainingSec = 0;
    target.puppetImmunityUntil = simTime + config.immunityCooldownSec;
    target.targetId = null;
  }
  if (controller && (!target || controller.puppetTargetId === target.id)) {
    controller.puppetTargetId = null;
  }
}
