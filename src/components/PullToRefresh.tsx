import { useEffect, useRef, useState } from 'react';
import { ArrowDown, Loader2 } from 'lucide-react';

interface PullToRefreshProps {
  enabled: boolean;
  onRefresh: () => Promise<void>;
}

const PULL_THRESHOLD_PX = 68;
const MAX_PULL_PX = 96;

function hasScrolledAncestor(target: EventTarget | null): boolean {
  let node = target instanceof HTMLElement ? target : null;
  while (node && node !== document.body && node !== document.documentElement) {
    if (node.scrollTop > 0) {
      return true;
    }
    node = node.parentElement;
  }
  return false;
}

export function PullToRefresh({ enabled, onRefresh }: PullToRefreshProps) {
  const [pullDistance, setPullDistance] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;

  const isRefreshingRef = useRef(false);
  isRefreshingRef.current = isRefreshing;

  const pullDistanceRef = useRef(0);
  pullDistanceRef.current = pullDistance;

  const startYRef = useRef<number | null>(null);
  const startXRef = useRef<number | null>(null);
  const isPullingRef = useRef(false);

  useEffect(() => {
    if (!enabled) {
      startYRef.current = null;
      startXRef.current = null;
      isPullingRef.current = false;
      setPullDistance(0);
      return;
    }

    const handleTouchStart = (e: TouchEvent) => {
      if (isRefreshingRef.current) return;
      if (e.touches.length !== 1) return;
      if (window.scrollY > 2) return;
      if (hasScrolledAncestor(e.target)) return;

      startYRef.current = e.touches[0].clientY;
      startXRef.current = e.touches[0].clientX;
      isPullingRef.current = false;
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (isRefreshingRef.current || startYRef.current === null || startXRef.current === null) {
        return;
      }
      if (e.touches.length !== 1) return;

      const currentY = e.touches[0].clientY;
      const currentX = e.touches[0].clientX;
      const dy = currentY - startYRef.current;
      const dx = currentX - startXRef.current;

      if (!isPullingRef.current) {
        if (dy < 8) {
          if (dy < -6) {
            startYRef.current = null;
            startXRef.current = null;
          }
          return;
        }
        if (Math.abs(dx) > Math.abs(dy) || window.scrollY > 2) {
          startYRef.current = null;
          startXRef.current = null;
          return;
        }
        isPullingRef.current = true;
      }

      if (dy <= 0) {
        setPullDistance(0);
        return;
      }

      if (e.cancelable) {
        e.preventDefault();
      }

      const damped = Math.min(MAX_PULL_PX, Math.round(dy * 0.48));
      setPullDistance(damped);
    };

    const resetGesture = () => {
      startYRef.current = null;
      startXRef.current = null;
      isPullingRef.current = false;
    };

    const handleTouchEnd = () => {
      const engaged = isPullingRef.current;
      const dist = pullDistanceRef.current;
      resetGesture();

      if (!engaged || isRefreshingRef.current) {
        setPullDistance(0);
        return;
      }

      if (dist >= PULL_THRESHOLD_PX) {
        isRefreshingRef.current = true;
        setIsRefreshing(true);
        setPullDistance(58);
        Promise.resolve(onRefreshRef.current())
          .catch(() => {
            // Handled by caller
          })
          .finally(() => {
            window.setTimeout(() => {
              isRefreshingRef.current = false;
              setIsRefreshing(false);
              setPullDistance(0);
            }, 220);
          });
      } else {
        setPullDistance(0);
      }
    };

    window.addEventListener('touchstart', handleTouchStart, { passive: true });
    window.addEventListener('touchmove', handleTouchMove, { passive: false });
    window.addEventListener('touchend', handleTouchEnd, { passive: true });
    window.addEventListener('touchcancel', handleTouchEnd, { passive: true });

    return () => {
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleTouchEnd);
      window.removeEventListener('touchcancel', handleTouchEnd);
    };
  }, [enabled]);

  const visible = isRefreshing || pullDistance > 6;
  const ready = pullDistance >= PULL_THRESHOLD_PX;
  const progress = Math.min(1, pullDistance / PULL_THRESHOLD_PX);

  return (
    <div
      aria-live="polite"
      className="fixed left-0 right-0 top-[calc(env(safe-area-inset-top)+68px)] z-40 flex justify-center pointer-events-none"
      style={{
        opacity: visible ? Math.max(0.2, progress) : 0,
        transform: `translate3d(0, ${visible ? Math.min(48, Math.round(pullDistance * 0.65)) : -24}px, 0)`,
        transition:
          isRefreshing || pullDistance === 0
            ? 'transform 180ms cubic-bezier(0.16, 1, 0.3, 1), opacity 180ms ease-out'
            : 'none',
      }}
    >
      <div
        className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-full border shadow-lg backdrop-blur-md text-xs font-semibold ${
          isRefreshing || ready
            ? 'bg-[#7C3AED] border-[#6D28D9] text-white shadow-purple-500/25'
            : 'bg-white/95 border-purple-200/80 text-slate-700 shadow-slate-900/10'
        }`}
      >
        {isRefreshing ? (
          <>
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            <span>Checking deposits &amp; updating...</span>
          </>
        ) : (
          <>
            <ArrowDown
              className="w-3.5 h-3.5 shrink-0"
              style={{
                transform: `rotate(${ready ? 180 : Math.round(progress * 180)}deg)`,
                transition: 'transform 140ms ease-out',
              }}
            />
            <span>{ready ? 'Release to refresh' : 'Pull down to refresh'}</span>
          </>
        )}
      </div>
    </div>
  );
}
