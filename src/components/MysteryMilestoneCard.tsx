import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Crown,
  Gift,
  Loader2,
  Lock,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import { authedFetchJson } from '../lib/authedFetch';
import { toUserFriendlyError } from '../lib/errorFormat';
import { playOtpArrivalDing } from '../lib/soundEffects';

export type ClientRewardTierId = 'tier_1' | 'tier_2' | 'tier_3';
export type ClientRewardTierStatus = 'locked' | 'ready_to_unlock' | 'claimed';

interface SanitizedTierItem {
  tierId: ClientRewardTierId;
  tierNumber: 1 | 2 | 3;
  tierName: string;
  shortLabel: string;
  status: ClientRewardTierStatus;
  claimedAt: string | null;
  rewardNaira: number | null;
}

interface SanitizedTierSummary {
  tierId: ClientRewardTierId;
  tierNumber: 1 | 2 | 3;
  tierName: string;
  shortLabel: string;
  progressPercent: number;
  status: ClientRewardTierStatus;
  allTiersClaimed: boolean;
  totalTiers: number;
  claimedCount: number;
  tiers: SanitizedTierItem[];
}

interface CelebrationPayload {
  tierNumber: number;
  tierName: string;
  shortLabel: string;
  rewardNaira: number;
}

interface MysteryMilestoneCardProps {
  onRewardClaimed: (newBalanceKobo: number) => void;
  onToast: (msg: string) => void;
}

export function MysteryMilestoneCard({
  onRewardClaimed,
  onToast,
}: MysteryMilestoneCardProps) {
  const [tierState, setTierState] = useState<SanitizedTierSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isClaiming, setIsClaiming] = useState(false);
  const [justUnlockedLabel, setJustUnlockedLabel] = useState<string | null>(null);
  const [celebration, setCelebration] = useState<CelebrationPayload | null>(null);

  const fetchTierState = useCallback(async () => {
    try {
      setLoadError(null);
      const { res, data } = await authedFetchJson<{
        ok?: boolean;
        tierState?: SanitizedTierSummary;
        error?: string;
      }>('/api/user/tiers', { method: 'GET' });
      if (!res.ok || !data.tierState) {
        throw new Error(data.error || 'Unable to load milestone progress right now.');
      }
      setTierState(data.tierState);
    } catch (err) {
      setLoadError(toUserFriendlyError(err, 'Unable to load milestone progress right now.'));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchTierState();
  }, [fetchTierState]);

  const handleUnlockReward = async () => {
    if (!tierState || tierState.status !== 'ready_to_unlock' || isClaiming) return;
    setIsClaiming(true);
    try {
      const { res, data } = await authedFetchJson<{
        ok?: boolean;
        claimed?: boolean;
        tierNumber?: number;
        tierName?: string;
        shortLabel?: string;
        rewardNaira?: number;
        newBalanceKobo?: number;
        tierState?: SanitizedTierSummary;
        error?: string;
      }>('/api/user/tiers/claim', {
        method: 'POST',
        body: JSON.stringify({ tierId: tierState.tierId }),
      });

      if (data.tierState) {
        setTierState(data.tierState);
      }

      if (!res.ok || !data.claimed || typeof data.rewardNaira !== 'number') {
        throw new Error(data.error || 'Unable to unlock this milestone reward right now.');
      }

      const unlockedTierNum = data.tierNumber ?? tierState.tierNumber;
      const unlockedShort = data.shortLabel || `Tier ${unlockedTierNum}`;

      if (typeof data.newBalanceKobo === 'number') {
        onRewardClaimed(data.newBalanceKobo);
      }

      setJustUnlockedLabel(`${unlockedShort} Unlocked`);
      playOtpArrivalDing();
      setCelebration({
        tierNumber: unlockedTierNum,
        tierName: data.tierName || tierState.tierName,
        shortLabel: unlockedShort,
        rewardNaira: data.rewardNaira,
      });
    } catch (err) {
      onToast(toUserFriendlyError(err, 'Unable to unlock reward right now.'));
    } finally {
      setIsClaiming(false);
    }
  };

  const renderTierIcon = (tierNumber: 1 | 2 | 3, allClaimed: boolean) => {
    if (allClaimed || tierNumber === 3) {
      return <Crown className="w-5 h-5" />;
    }
    if (tierNumber === 2) {
      return <Trophy className="w-5 h-5" />;
    }
    return <Gift className="w-5 h-5" />;
  };

  if (isLoading) {
    return (
      <section
        aria-label="Mystery Milestone"
        className="bg-white border border-purple-100/90 shadow-sm rounded-3xl p-5 space-y-4 animate-pulse"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-purple-100" />
            <div className="space-y-1.5">
              <div className="h-2.5 w-24 rounded-full bg-purple-100" />
              <div className="h-4 w-40 rounded-full bg-slate-200" />
            </div>
          </div>
          <div className="h-6 w-12 rounded-full bg-purple-100" />
        </div>
        <div className="h-3.5 w-full rounded-full bg-purple-100" />
        <div className="h-12 w-full rounded-full bg-slate-100" />
      </section>
    );
  }

  if (loadError || !tierState) {
    return (
      <section
        aria-label="Mystery Milestone"
        className="bg-white border border-purple-100 shadow-sm rounded-3xl p-5 flex items-center justify-between gap-3"
      >
        <div className="min-w-0">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#7C3AED]">
            Mystery Milestone
          </div>
          <p className="text-xs text-slate-600 mt-0.5">
            {loadError || 'Unable to load your milestone progress.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setIsLoading(true);
            void fetchTierState();
          }}
          className="min-h-[40px] px-4 py-2 text-xs font-bold text-[#7C3AED] bg-[#F5F3FF] hover:bg-purple-100 rounded-full cursor-pointer shrink-0 transition-colors"
        >
          Retry
        </button>
      </section>
    );
  }

  const progressClamped = Math.max(0, Math.min(100, Math.round(tierState.progressPercent)));
  const isReady = tierState.status === 'ready_to_unlock';
  const isAllClaimed = tierState.allTiersClaimed;
  const claimedTiers = tierState.tiers.filter((t) => t.status === 'claimed');

  return (
    <>
      <section
        aria-label="Mystery Milestone"
        className="relative overflow-hidden bg-white border border-purple-100 shadow-sm rounded-3xl p-5 space-y-4"
      >
        {/* Subtle violet ambient top accent */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-16 -right-12 w-44 h-44 rounded-full bg-purple-200/35 blur-3xl"
        />

        {/* Header: Tier Identity + Clean Progress Percent */}
        <div className="relative flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 shadow-xs ${
                isAllClaimed
                  ? 'bg-emerald-50 text-emerald-600 border border-emerald-200/80'
                  : isReady
                  ? 'bg-gradient-to-br from-[#7C3AED] to-emerald-500 text-white shadow-purple-500/25'
                  : 'bg-[#F5F3FF] text-[#7C3AED] border border-purple-100'
              }`}
            >
              {renderTierIcon(tierState.tierNumber, isAllClaimed)}
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#7C3AED]">
                Mystery Milestone
              </div>
              <h2 className="text-base font-bold text-slate-900 font-display truncate">
                {isAllClaimed ? 'All VIP Milestones Unlocked' : tierState.tierName}
              </h2>
            </div>
          </div>

          <div className="text-right shrink-0">
            <div
              className={`text-lg font-extrabold tabular-nums leading-tight ${
                isAllClaimed || isReady ? 'text-emerald-600' : 'text-[#6D28D9]'
              }`}
            >
              {progressClamped}%
            </div>
            <div className="text-[10px] font-semibold text-slate-400">
              {isAllClaimed
                ? 'Complete'
                : isReady
                ? 'Ready!'
                : `Stage ${tierState.tierNumber} of ${tierState.totalTiers}`}
            </div>
          </div>
        </div>

        {/* Unlocked Tier Confirmation Strip (shown once any tier is claimed) */}
        {(justUnlockedLabel || claimedTiers.length > 0) && (
          <div className="relative flex flex-wrap items-center gap-2">
            {claimedTiers.map((tier) => (
              <div
                key={tier.tierId}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200/80 text-emerald-700 text-[11px] font-bold"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>{tier.shortLabel} Unlocked</span>
              </div>
            ))}
          </div>
        )}

        {/* Animated Rounded Purple Progress Bar */}
        <div className="relative space-y-2">
          <div
            role="progressbar"
            aria-valuenow={progressClamped}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`${tierState.tierName} progress`}
            className="w-full h-3.5 rounded-full bg-purple-100/90 overflow-hidden p-0.5 shadow-inner"
          >
            <div
              className={`h-full rounded-full transition-[width] duration-700 ease-out relative overflow-hidden ${
                isAllClaimed
                  ? 'bg-gradient-to-r from-emerald-500 to-teal-500'
                  : isReady
                  ? 'bg-gradient-to-r from-[#7C3AED] via-[#8B5CF6] to-emerald-500'
                  : 'bg-gradient-to-r from-[#6D28D9] via-[#7C3AED] to-[#A855F7]'
              }`}
              style={{ width: `${Math.max(progressClamped, progressClamped > 0 ? 4 : 0)}%` }}
            >
              {progressClamped > 0 && !isAllClaimed && (
                <span
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-r from-transparent via-white/30 to-transparent animate-pulse"
                />
              )}
            </div>
          </div>

          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <span>
              {isAllClaimed
                ? 'You have unlocked every mystery bonus tier!'
                : isReady
                ? 'Milestone reached! Tap below to reveal your cash bonus.'
                : 'Complete successful orders to fill your mystery bar.'}
            </span>
          </div>
        </div>

        {/* Status Pill Button Directly Below Progress Bar */}
        <div className="relative pt-0.5">
          {isAllClaimed ? (
            <div className="w-full min-h-[48px] px-5 py-3 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm font-bold flex items-center justify-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Tier 3 Unlocked</span>
            </div>
          ) : isReady ? (
            <button
              type="button"
              onClick={() => void handleUnlockReward()}
              disabled={isClaiming}
              className="w-full min-h-[48px] px-5 py-3 rounded-full bg-gradient-to-r from-[#7C3AED] via-[#6D28D9] to-emerald-500 hover:from-[#6D28D9] hover:to-emerald-600 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-lg shadow-purple-500/25 animate-pulse hover:animate-none active:scale-[0.98] transition-all cursor-pointer disabled:opacity-70 disabled:animate-none"
            >
              {isClaiming ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span>Unlocking Reward...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4 shrink-0" />
                  <span>Unlock Reward</span>
                </>
              )}
            </button>
          ) : (
            <button
              type="button"
              disabled
              className="w-full min-h-[48px] px-5 py-3 rounded-full bg-slate-100 border border-slate-200/90 text-slate-400 text-sm font-semibold flex items-center justify-center gap-2 cursor-not-allowed"
            >
              <Lock className="w-4 h-4 shrink-0" />
              <span>In Progress...</span>
            </button>
          )}
        </div>
      </section>

      {/* Clean Celebration Pop-Up Modal */}
      {celebration && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Milestone Reward Unlocked"
          onClick={() => setCelebration(null)}
        >
          <div
            className="relative w-full max-w-sm bg-white border border-purple-100 rounded-3xl p-6 shadow-2xl text-center space-y-4 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-14 left-1/2 -translate-x-1/2 w-56 h-32 rounded-full bg-gradient-to-r from-purple-300/40 via-emerald-300/35 to-purple-300/40 blur-2xl"
            />

            <button
              type="button"
              onClick={() => setCelebration(null)}
              aria-label="Close celebration popup"
              className="absolute top-3.5 right-3.5 min-w-[40px] min-h-[40px] rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="relative mx-auto w-16 h-16 rounded-2xl bg-gradient-to-br from-[#7C3AED] to-emerald-500 text-white flex items-center justify-center shadow-lg shadow-purple-500/30">
              <Gift className="w-8 h-8" />
            </div>

            <div className="relative space-y-2">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{celebration.shortLabel} Unlocked</span>
              </div>

              <h3 className="text-xl font-extrabold text-slate-900 font-display leading-snug">
                🎉 Congratulations!
              </h3>

              <p className="text-sm font-semibold text-slate-700 leading-relaxed">
                You unlocked Tier {celebration.tierNumber}:{' '}
                <span className="text-emerald-600 font-extrabold">
                  ₦{celebration.rewardNaira.toLocaleString()}
                </span>{' '}
                added to your wallet!
              </p>

              <p className="text-xs text-slate-500">
                Your bonus credit is live in your wallet now and ready to spend on Twele SMS orders.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setCelebration(null)}
              className="relative w-full min-h-[48px] px-5 py-3 rounded-full bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-sm font-bold shadow-md shadow-purple-500/20 active:scale-[0.98] transition-all cursor-pointer"
            >
              Awesome, Continue
            </button>
          </div>
        </div>
      )}
    </>
  );
}
