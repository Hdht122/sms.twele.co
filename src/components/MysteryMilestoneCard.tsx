import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Gift,
  Loader2,
  Sparkles,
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

      if (typeof data.newBalanceKobo === 'number') {
        onRewardClaimed(data.newBalanceKobo);
      }

      playOtpArrivalDing();
      setCelebration({
        tierNumber: unlockedTierNum,
        rewardNaira: data.rewardNaira,
      });
    } catch (err) {
      onToast(toUserFriendlyError(err, 'Unable to unlock reward right now.'));
    } finally {
      setIsClaiming(false);
    }
  };

  if (isLoading) {
    return (
      <section
        aria-label="Exclusive Mystery Reward"
        className="bg-white border border-purple-100 shadow-sm rounded-3xl p-5 space-y-3.5 animate-pulse"
      >
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-purple-100 shrink-0" />
          <div className="space-y-1.5 min-w-0 flex-1">
            <div className="h-4 w-44 rounded-full bg-slate-200" />
            <div className="h-3 w-56 rounded-full bg-purple-50" />
          </div>
        </div>
        <div className="h-4 w-full rounded-full bg-purple-100" />
        <div className="h-11 w-full rounded-full bg-slate-100" />
      </section>
    );
  }

  if (loadError || !tierState) {
    return (
      <section
        aria-label="Exclusive Mystery Reward"
        className="bg-white border border-purple-100 shadow-sm rounded-3xl p-4 sm:p-5 flex items-center justify-between gap-3"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-2xl bg-[#F5F3FF] border border-purple-100 flex items-center justify-center text-[#7C3AED] shrink-0">
            <Gift className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900 font-display truncate">
              Exclusive Mystery Reward
            </h3>
            <p className="text-xs text-slate-500 truncate">
              Fills automatically with every successful order
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setIsLoading(true);
            void fetchTierState();
          }}
          className="min-h-[38px] px-3.5 py-1.5 text-xs font-bold text-[#7C3AED] bg-[#F5F3FF] hover:bg-purple-100 rounded-full cursor-pointer shrink-0 transition-colors"
        >
          Retry
        </button>
      </section>
    );
  }

  const progressClamped = Math.max(0, Math.min(100, Math.round(tierState.progressPercent)));
  const isReady = tierState.status === 'ready_to_unlock';
  const isAllClaimed = tierState.allTiersClaimed;

  return (
    <>
      <section
        aria-label="Exclusive Mystery Reward"
        className="relative overflow-hidden bg-white border border-purple-100 shadow-sm rounded-3xl p-5 space-y-4"
      >
        {/* Subtle violet ambient top accent */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-16 -right-12 w-44 h-44 rounded-full bg-purple-200/35 blur-3xl"
        />

        {/* Header: Clean purple gift icon with title & subtitle (Zero raw dev labels or percentages) */}
        <div className="relative flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-[#F5F3FF] border border-purple-100 flex items-center justify-center text-[#7C3AED] shrink-0 shadow-xs">
            <Gift className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-bold text-slate-900 font-display leading-tight truncate">
              Exclusive Mystery Reward
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              Fills automatically with every successful order
            </p>
          </div>
        </div>

        {/* Thick, smooth, pill-shaped purple gradient bar that animates as it fills (No percentage numbers) */}
        <div className="relative">
          <div
            role="progressbar"
            aria-valuenow={progressClamped}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Exclusive Mystery Reward Progress"
            className="w-full h-4 rounded-full bg-purple-100/90 overflow-hidden p-0.5 shadow-inner"
          >
            <div
              className={`h-full rounded-full transition-[width] duration-700 ease-out relative overflow-hidden ${
                isAllClaimed
                  ? 'bg-gradient-to-r from-emerald-500 to-teal-500'
                  : isReady
                  ? 'bg-gradient-to-r from-[#7C3AED] via-[#8B5CF6] to-[#C084FC]'
                  : 'bg-gradient-to-r from-[#6D28D9] via-[#7C3AED] to-[#A855F7]'
              }`}
              style={{
                width: isAllClaimed
                  ? '100%'
                  : `${Math.max(progressClamped, progressClamped > 0 ? 5 : 0)}%`,
              }}
            >
              {progressClamped > 0 && !isAllClaimed && (
                <span
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-r from-transparent via-white/30 to-transparent animate-pulse"
                />
              )}
            </div>
          </div>
        </div>

        {/* Status Pill / Unlock Button */}
        <div className="relative pt-0.5">
          {isAllClaimed ? (
            <div className="w-full min-h-[46px] px-5 py-2.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs sm:text-sm font-bold flex items-center justify-center gap-2 select-none">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>All Mystery Rewards Unlocked!</span>
            </div>
          ) : isReady ? (
            <button
              type="button"
              onClick={() => void handleUnlockReward()}
              disabled={isClaiming}
              className="w-full min-h-[48px] px-5 py-3 rounded-full bg-gradient-to-r from-[#7C3AED] via-[#6D28D9] to-[#9333EA] hover:from-[#6D28D9] hover:to-[#7E22CE] text-white text-sm font-bold flex items-center justify-center gap-2 shadow-lg shadow-purple-500/25 animate-pulse hover:animate-none active:scale-[0.98] transition-all cursor-pointer disabled:opacity-70 disabled:animate-none"
            >
              {isClaiming ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span>Unlocking Reward...</span>
                </>
              ) : (
                <span>🎁 Tap to Unlock Reward</span>
              )}
            </button>
          ) : (
            <div className="w-full min-h-[44px] px-5 py-2.5 rounded-full bg-slate-50 border border-purple-100/80 text-slate-500 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 select-none">
              <Sparkles className="w-3.5 h-3.5 text-[#7C3AED]/70 animate-pulse shrink-0" />
              <span>Milestone in progress...</span>
            </div>
          )}
        </div>
      </section>

      {/* Celebratory Reward Modal */}
      {celebration && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Mystery Reward Unlocked"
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

            <div className="relative mx-auto w-16 h-16 rounded-2xl bg-gradient-to-br from-[#7C3AED] to-[#9333EA] text-white flex items-center justify-center shadow-lg shadow-purple-500/30">
              <Gift className="w-8 h-8" />
            </div>

            <div className="relative space-y-2">
              <h3 className="text-xl font-extrabold text-slate-900 font-display leading-snug">
                🎉 Congratulations!
              </h3>

              <p className="text-sm font-semibold text-slate-700 leading-relaxed">
                🎉 You unlocked a{' '}
                <span className="text-emerald-600 font-extrabold">
                  ₦{celebration.rewardNaira.toLocaleString()}
                </span>{' '}
                cash bonus! Added to your wallet.
              </p>

              <p className="text-xs text-slate-500">
                Your bonus credit is immediately available in your wallet to spend on any Twele SMS orders.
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
