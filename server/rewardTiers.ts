/**
 * Server-only Customer Reward Tier engine for Twele SMS.
 *
 * PRIVACY RULE:
 * Raw Naira/Kobo spend targets and customer cumulative spend totals live ONLY
 * in this server module and must NEVER be serialized into API responses or
 * imported by client code under `src/`.
 */

export type RewardTierId = 'tier_1' | 'tier_2' | 'tier_3';
export type RewardTierStatus = 'locked' | 'ready_to_unlock' | 'claimed';

export interface RewardTierDefinition {
  readonly id: RewardTierId;
  readonly tierNumber: 1 | 2 | 3;
  readonly tierName: string;
  readonly shortLabel: string;
  /** Silent cumulative completed-order spend target in kobo (₦1 = 100 kobo). */
  readonly targetKobo: number;
  /** Non-withdrawable wallet credit bonus in kobo (₦1 = 100 kobo). */
  readonly rewardKobo: number;
  /** Non-withdrawable wallet credit bonus in Naira. */
  readonly rewardNaira: number;
}

export const REWARD_TIERS: readonly RewardTierDefinition[] = [
  {
    id: 'tier_1',
    tierNumber: 1,
    tierName: 'Tier 1 Mystery Reward',
    shortLabel: 'Tier 1',
    targetKobo: 2_000_000, // ₦20,000 silent spend target
    rewardKobo: 100_000, // ₦1,000 wallet credit
    rewardNaira: 1_000,
  },
  {
    id: 'tier_2',
    tierNumber: 2,
    tierName: 'Tier 2 Milestone',
    shortLabel: 'Tier 2',
    targetKobo: 5_000_000, // ₦50,000 silent spend target
    rewardKobo: 200_000, // ₦2,000 wallet credit
    rewardNaira: 2_000,
  },
  {
    id: 'tier_3',
    tierNumber: 3,
    tierName: 'Tier 3 VIP Box',
    shortLabel: 'Tier 3',
    targetKobo: 10_000_000, // ₦100,000 silent spend target
    rewardKobo: 400_000, // ₦4,000 wallet credit
    rewardNaira: 4_000,
  },
] as const;

export const REWARD_TIER_BY_ID: Readonly<Record<RewardTierId, RewardTierDefinition>> = {
  tier_1: REWARD_TIERS[0],
  tier_2: REWARD_TIERS[1],
  tier_3: REWARD_TIERS[2],
};

export function isRewardTierId(value: unknown): value is RewardTierId {
  return value === 'tier_1' || value === 'tier_2' || value === 'tier_3';
}

export interface ClaimedTierRecord {
  tierId: RewardTierId;
  claimedAt: string | null;
  rewardNaira?: number | null;
}

export interface SanitizedTierItem {
  tierId: RewardTierId;
  tierNumber: 1 | 2 | 3;
  tierName: string;
  shortLabel: string;
  status: RewardTierStatus;
  claimedAt: string | null;
  /** Revealed ONLY after the tier has been claimed; null while locked or unclaimed. */
  rewardNaira: number | null;
}

/**
 * Privacy-safe payload returned to the client UI.
 * Deliberately omits raw Naira target amounts and cumulative spend totals.
 */
export interface SanitizedRewardTierSummary {
  tierId: RewardTierId;
  tierNumber: 1 | 2 | 3;
  tierName: string;
  shortLabel: string;
  progressPercent: number;
  status: RewardTierStatus;
  allTiersClaimed: boolean;
  totalTiers: number;
  claimedCount: number;
  tiers: SanitizedTierItem[];
}

export interface SpendOrderLike {
  status?: unknown;
  costCents?: unknown;
  costKobo?: unknown;
}

/**
 * Sums cumulative spend in kobo from SUCCESSFUL, COMPLETED orders ONLY.
 * Refunded, cancelled, active, processing, failed, or timed-out orders return 0.
 */
export function computeCompletedSpendKobo(
  virtualOrders: ReadonlyArray<SpendOrderLike>,
  serviceOrders: ReadonlyArray<SpendOrderLike>
): number {
  let totalKobo = 0;

  for (const order of virtualOrders) {
    if (String(order.status ?? '').trim().toLowerCase() !== 'completed') {
      continue;
    }
    const cost = Math.round(Number(order.costCents ?? 0));
    if (Number.isFinite(cost) && cost > 0) {
      totalKobo += cost;
    }
  }

  for (const order of serviceOrders) {
    if (String(order.status ?? '').trim().toLowerCase() !== 'completed') {
      continue;
    }
    const cost = Math.round(Number(order.costKobo ?? 0));
    if (Number.isFinite(cost) && cost > 0) {
      totalKobo += cost;
    }
  }

  return totalKobo;
}

/**
 * Computes the sanitized reward tier progress payload for the client.
 * Never exposes targetKobo, targetNaira, totalSpendKobo, or remaining spend.
 */
export function computeTierProgressState(
  completedSpendKobo: number,
  claimedRecords: ReadonlyArray<ClaimedTierRecord>
): SanitizedRewardTierSummary {
  const safeSpendKobo =
    Number.isFinite(completedSpendKobo) && completedSpendKobo > 0
      ? Math.floor(completedSpendKobo)
      : 0;

  const claimedMap = new Map<RewardTierId, ClaimedTierRecord>();
  for (const rec of claimedRecords) {
    if (isRewardTierId(rec.tierId)) {
      claimedMap.set(rec.tierId, rec);
    }
  }

  const tiers: SanitizedTierItem[] = REWARD_TIERS.map((def) => {
    const claim = claimedMap.get(def.id);
    if (claim) {
      return {
        tierId: def.id,
        tierNumber: def.tierNumber,
        tierName: def.tierName,
        shortLabel: def.shortLabel,
        status: 'claimed',
        claimedAt: claim.claimedAt ?? null,
        rewardNaira: def.rewardNaira,
      };
    }

    const reached = safeSpendKobo >= def.targetKobo;
    return {
      tierId: def.id,
      tierNumber: def.tierNumber,
      tierName: def.tierName,
      shortLabel: def.shortLabel,
      status: reached ? 'ready_to_unlock' : 'locked',
      claimedAt: null,
      rewardNaira: null,
    };
  });

  const nextUnclaimedDef = REWARD_TIERS.find((def) => !claimedMap.has(def.id));
  const claimedCount = claimedMap.size;

  if (!nextUnclaimedDef) {
    const topTier = REWARD_TIERS[REWARD_TIERS.length - 1];
    return {
      tierId: topTier.id,
      tierNumber: topTier.tierNumber,
      tierName: topTier.tierName,
      shortLabel: topTier.shortLabel,
      progressPercent: 100,
      status: 'claimed',
      allTiersClaimed: true,
      totalTiers: REWARD_TIERS.length,
      claimedCount,
      tiers,
    };
  }

  const rawPercent = Math.floor((safeSpendKobo / nextUnclaimedDef.targetKobo) * 100);
  const progressPercent = Math.max(0, Math.min(100, rawPercent));
  const status: RewardTierStatus =
    safeSpendKobo >= nextUnclaimedDef.targetKobo ? 'ready_to_unlock' : 'locked';

  return {
    tierId: nextUnclaimedDef.id,
    tierNumber: nextUnclaimedDef.tierNumber,
    tierName: nextUnclaimedDef.tierName,
    shortLabel: nextUnclaimedDef.shortLabel,
    progressPercent,
    status,
    allTiersClaimed: false,
    totalTiers: REWARD_TIERS.length,
    claimedCount,
    tiers,
  };
}

export type ClaimEligibilityResult =
  | {
      eligible: true;
      tier: RewardTierDefinition;
    }
  | {
      eligible: false;
      reason: 'invalid_tier' | 'already_claimed' | 'locked' | 'all_claimed';
      tier?: RewardTierDefinition;
    };

/**
 * Evaluates whether a user is eligible to claim the requested tier (or the next
 * unclaimed tier if none is explicitly passed).
 */
export function evaluateTierClaimEligibility(
  completedSpendKobo: number,
  claimedTierIds: ReadonlySet<string>,
  requestedTierId?: string
): ClaimEligibilityResult {
  const safeSpendKobo =
    Number.isFinite(completedSpendKobo) && completedSpendKobo > 0
      ? Math.floor(completedSpendKobo)
      : 0;

  let targetTier: RewardTierDefinition | undefined;

  if (requestedTierId !== undefined && requestedTierId !== '') {
    if (!isRewardTierId(requestedTierId)) {
      return { eligible: false, reason: 'invalid_tier' };
    }
    targetTier = REWARD_TIER_BY_ID[requestedTierId];
  } else {
    targetTier = REWARD_TIERS.find((t) => !claimedTierIds.has(t.id));
    if (!targetTier) {
      return { eligible: false, reason: 'all_claimed' };
    }
  }

  if (claimedTierIds.has(targetTier.id)) {
    return { eligible: false, reason: 'already_claimed', tier: targetTier };
  }

  if (safeSpendKobo < targetTier.targetKobo) {
    return { eligible: false, reason: 'locked', tier: targetTier };
  }

  return { eligible: true, tier: targetTier };
}
