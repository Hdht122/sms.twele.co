import assert from 'node:assert/strict';
import {
  computeCompletedSpendKobo,
  computeTierProgressState,
  evaluateTierClaimEligibility,
  REWARD_TIERS,
} from './rewardTiers.ts';

// 1. Spend aggregation: count ONLY completed orders (exclude refunded, cancelled, active, processing, timed_out)
const spend = computeCompletedSpendKobo(
  [
    { status: 'completed', costCents: 1_200_000 }, // ₦12,000 -> counts
    { status: 'refunded', costCents: 5_000_000 }, // ignored
    { status: 'cancelled', costCents: 3_000_000 }, // ignored
    { status: 'active', costCents: 2_500_000 }, // ignored
    { status: 'timed_out', costCents: 1_500_000 }, // ignored
    { status: 'completed', costCents: -50_000 }, // invalid negative ignored
  ],
  [
    { status: 'completed', costKobo: 800_000 }, // ₦8,000 -> counts (total = ₦20,000)
    { status: 'processing', costKobo: 900_000 }, // ignored
    { status: 'failed', costKobo: 400_000 }, // ignored
    { status: 'refunded', costKobo: 1_000_000 }, // ignored
  ]
);
assert.equal(spend, 2_000_000, 'Only completed virtual + service orders must count toward spend');

// 2. Partial progress (₦10,000 = 50% of Tier 1 -> locked)
const halfWay = computeTierProgressState(1_000_000, []);
assert.equal(halfWay.tierId, 'tier_1');
assert.equal(halfWay.tierName, 'Tier 1 Mystery Reward');
assert.equal(halfWay.progressPercent, 50);
assert.equal(halfWay.status, 'locked');
assert.equal(halfWay.allTiersClaimed, false);
assert.equal(halfWay.tiers[0].rewardNaira, null, 'Unclaimed tier must not leak reward amount');

// 3. Privacy check: serialized client payload must NEVER contain raw Naira targets or spend fields
const serializedHalf = JSON.stringify(halfWay);
for (const forbidden of [
  '20000',
  '50000',
  '100000',
  '2000000',
  '5000000',
  '10000000',
  'targetKobo',
  'targetNaira',
  'totalSpend',
  'completedSpend',
]) {
  assert.equal(
    serializedHalf.includes(forbidden),
    false,
    `Sanitized tier payload must never expose "${forbidden}"`
  );
}

// 4. Eligibility while locked -> rejected
const lockedCheck = evaluateTierClaimEligibility(1_999_900, new Set(), 'tier_1');
assert.equal(lockedCheck.eligible, false);
if (!lockedCheck.eligible) {
  assert.equal(lockedCheck.reason, 'locked');
}

// 5. Tier 1 reached (₦20,000 -> 100% ready_to_unlock -> ₦1,000 credit)
const tier1Ready = computeTierProgressState(2_000_000, []);
assert.equal(tier1Ready.tierId, 'tier_1');
assert.equal(tier1Ready.progressPercent, 100);
assert.equal(tier1Ready.status, 'ready_to_unlock');

const tier1Eligible = evaluateTierClaimEligibility(2_000_000, new Set(), 'tier_1');
assert.equal(tier1Eligible.eligible, true);
if (tier1Eligible.eligible) {
  assert.equal(tier1Eligible.tier.rewardNaira, 1_000);
  assert.equal(tier1Eligible.tier.rewardKobo, 100_000);
}

// 6. Double-claim prevention (idempotency)
const doubleClaim = evaluateTierClaimEligibility(2_000_000, new Set(['tier_1']), 'tier_1');
assert.equal(doubleClaim.eligible, false);
if (!doubleClaim.eligible) {
  assert.equal(doubleClaim.reason, 'already_claimed');
}

// 7. After claiming Tier 1 at ₦20,000 spend, bar automatically advances to Tier 2 (40% toward ₦50,000)
const afterTier1 = computeTierProgressState(2_000_000, [
  { tierId: 'tier_1', claimedAt: '2026-12-18T00:00:00.000Z', rewardNaira: 1_000 },
]);
assert.equal(afterTier1.tierId, 'tier_2');
assert.equal(afterTier1.tierName, 'Tier 2 Milestone');
assert.equal(afterTier1.progressPercent, 40);
assert.equal(afterTier1.status, 'locked');
assert.equal(afterTier1.tiers[0].status, 'claimed');
assert.equal(afterTier1.tiers[1].status, 'locked');

// 8. Tier 2 reached (₦50,000 -> ₦2,000 credit) -> after claim advances to Tier 3 (50% toward ₦100,000)
const tier2Eligible = evaluateTierClaimEligibility(5_000_000, new Set(['tier_1']), 'tier_2');
assert.equal(tier2Eligible.eligible, true);
if (tier2Eligible.eligible) {
  assert.equal(tier2Eligible.tier.rewardNaira, 2_000);
}
const afterTier2 = computeTierProgressState(5_000_000, [
  { tierId: 'tier_1', claimedAt: '2026-12-18T00:00:00.000Z' },
  { tierId: 'tier_2', claimedAt: '2026-12-18T00:01:00.000Z' },
]);
assert.equal(afterTier2.tierId, 'tier_3');
assert.equal(afterTier2.tierName, 'Tier 3 VIP Box');
assert.equal(afterTier2.progressPercent, 50);
assert.equal(afterTier2.status, 'locked');

// 9. Tier 3 reached (₦100,000 -> ₦4,000 credit) -> after claim all tiers claimed
const tier3Eligible = evaluateTierClaimEligibility(
  10_000_000,
  new Set(['tier_1', 'tier_2']),
  'tier_3'
);
assert.equal(tier3Eligible.eligible, true);
if (tier3Eligible.eligible) {
  assert.equal(tier3Eligible.tier.rewardNaira, 4_000);
}
const allDone = computeTierProgressState(12_000_000, [
  { tierId: 'tier_1', claimedAt: '2026-12-18T00:00:00.000Z' },
  { tierId: 'tier_2', claimedAt: '2026-12-18T00:01:00.000Z' },
  { tierId: 'tier_3', claimedAt: '2026-12-18T00:02:00.000Z' },
]);
assert.equal(allDone.allTiersClaimed, true);
assert.equal(allDone.status, 'claimed');
assert.equal(allDone.progressPercent, 100);
assert.equal(allDone.claimedCount, REWARD_TIERS.length);

// 10. Invalid tier ID rejected
const invalidTier = evaluateTierClaimEligibility(10_000_000, new Set(), 'tier_99');
assert.equal(invalidTier.eligible, false);
if (!invalidTier.eligible) {
  assert.equal(invalidTier.reason, 'invalid_tier');
}

console.log('ALL REWARD TIER TESTS PASSED (10/10 assertions verified)');
