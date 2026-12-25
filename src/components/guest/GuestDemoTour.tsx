import { useCallback, useEffect, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';
import { GUEST_TOUR_STEPS, useGuestMode } from '../../context/GuestModeContext';
import { cn } from '../../lib/cn';
import type { NavRouteId } from '../../types/dashboard';

interface GuestDemoTourProps {
  onNavigate: (route: NavRouteId) => void;
}

export interface TargetRect {
  top: number;
  left: number;
  width: number;
  height: number;
  right: number;
  bottom: number;
}

export interface CoachMarkPlacement {
  mode: 'anchored-right' | 'anchored-below' | 'fallback-bottom';
  top?: number;
  left?: number;
}

const SPOTLIGHT_PADDING = 6;
const POPOVER_WIDTH = 340;
const ESTIMATED_POPOVER_HEIGHT = 250;
const DESKTOP_BREAKPOINT = 768;

export function areTargetRectsEqual(
  a: TargetRect | null,
  b: TargetRect | null,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    Math.round(a.top) === Math.round(b.top) &&
    Math.round(a.left) === Math.round(b.left) &&
    Math.round(a.width) === Math.round(b.width) &&
    Math.round(a.height) === Math.round(b.height)
  );
}

export function computeCoachMarkPosition(
  rect: TargetRect | null,
  viewportWidth: number,
  viewportHeight: number,
  targetId: string,
): CoachMarkPlacement {
  if (!rect || viewportWidth < DESKTOP_BREAKPOINT) {
    return { mode: 'fallback-bottom' };
  }

  if (targetId.startsWith('nav-')) {
    const desiredLeft = rect.right + 16;
    const maxLeft = Math.max(16, viewportWidth - POPOVER_WIDTH - 16);
    const clampedLeft = Math.min(desiredLeft, maxLeft);
    const maxTop = Math.max(16, viewportHeight - ESTIMATED_POPOVER_HEIGHT - 16);
    const clampedTop = Math.max(16, Math.min(rect.top, maxTop));
    return {
      mode: 'anchored-right',
      top: clampedTop,
      left: clampedLeft,
    };
  }

  const desiredTop = rect.bottom + 16;
  const maxTop = Math.max(16, viewportHeight - ESTIMATED_POPOVER_HEIGHT - 16);
  const clampedTop = Math.min(desiredTop, maxTop);
  const centeredLeft = rect.left + rect.width / 2 - POPOVER_WIDTH / 2;
  const maxLeft = Math.max(16, viewportWidth - POPOVER_WIDTH - 16);
  const clampedLeft = Math.max(16, Math.min(centeredLeft, maxLeft));

  return {
    mode: 'anchored-below',
    top: clampedTop,
    left: clampedLeft,
  };
}

function findVisibleTargetElement(targetId: string): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  try {
    const nodes = document.querySelectorAll<HTMLElement>(
      `[data-tour-id="${targetId}"]`,
    );
    for (const el of nodes) {
      if (typeof el.getBoundingClientRect !== 'function') continue;
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        return el;
      }
    }
  } catch {
    return null;
  }
  return null;
}

function measureRect(el: HTMLElement | null): TargetRect | null {
  if (!el || typeof el.getBoundingClientRect !== 'function') return null;
  try {
    const r = el.getBoundingClientRect();
    if (
      !Number.isFinite(r.width) ||
      !Number.isFinite(r.height) ||
      r.width <= 0 ||
      r.height <= 0
    ) {
      return null;
    }
    return {
      top: Math.round(r.top),
      left: Math.round(r.left),
      width: Math.round(r.width),
      height: Math.round(r.height),
      right: Math.round(r.right),
      bottom: Math.round(r.bottom),
    };
  } catch {
    return null;
  }
}

/**
 * Non-blocking Spotlight Coach-Mark Overlay rendered exclusively inside read-only Guest Mode.
 * Uses a pointer-events-none cutout visual halo and pointer-events-auto strictly on the popover
 * card itself so background UI controls can never be locked out even if a target is missing or 0x0.
 */
export function GuestDemoTour({ onNavigate }: GuestDemoTourProps) {
  const {
    isGuestMode,
    tourStepIndex,
    isTourDismissed,
    setTourStep,
    dismissTour,
  } = useGuestMode();

  const safeIndex = Math.max(
    0,
    Math.min(GUEST_TOUR_STEPS.length - 1, tourStepIndex),
  );
  const currentStep = GUEST_TOUR_STEPS[safeIndex];
  const isFirst = safeIndex === 0;
  const isLast = safeIndex === GUEST_TOUR_STEPS.length - 1;
  const prefersReducedMotion = useReducedMotion();

  const [targetRect, setTargetRect] = useState<TargetRect | null>(null);
  const [viewport, setViewport] = useState<{ width: number; height: number }>(
    () =>
      typeof window !== 'undefined'
        ? { width: window.innerWidth, height: window.innerHeight }
        : { width: 1280, height: 800 },
  );

  const goToStep = useCallback(
    (nextIndex: number) => {
      const clamped = Math.max(
        0,
        Math.min(GUEST_TOUR_STEPS.length - 1, nextIndex),
      );
      const targetStep = GUEST_TOUR_STEPS[clamped];
      setTourStep(clamped);
      onNavigate(targetStep.routeId);
    },
    [onNavigate, setTourStep],
  );

  const refreshTargetMeasurement = useCallback(() => {
    if (typeof window === 'undefined' || !isGuestMode || isTourDismissed) {
      setTargetRect((prev) => (prev === null ? prev : null));
      return;
    }

    const nextWidth = window.innerWidth;
    const nextHeight = window.innerHeight;
    setViewport((prev) =>
      prev.width === nextWidth && prev.height === nextHeight
        ? prev
        : { width: nextWidth, height: nextHeight },
    );

    const el = findVisibleTargetElement(currentStep.targetId);
    const nextRect = measureRect(el);
    setTargetRect((prev) =>
      areTargetRectsEqual(prev, nextRect) ? prev : nextRect,
    );
  }, [currentStep.targetId, isGuestMode, isTourDismissed]);

  useEffect(() => {
    if (!isGuestMode || isTourDismissed || typeof window === 'undefined') {
      return;
    }

    refreshTargetMeasurement();
    const rafId = window.requestAnimationFrame(refreshTargetMeasurement);
    const settleTimer = window.setTimeout(refreshTargetMeasurement, 220);

    const handleViewportChange = () => {
      refreshTargetMeasurement();
    };

    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('scroll', handleViewportChange, true);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(settleTimer);
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('scroll', handleViewportChange, true);
    };
  }, [isGuestMode, isTourDismissed, refreshTargetMeasurement, safeIndex]);

  // Escape key dismissal.
  useEffect(() => {
    if (!isGuestMode || isTourDismissed || typeof window === 'undefined') {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        dismissTour();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [dismissTour, isGuestMode, isTourDismissed]);

  // Direct click-through advance when user clicks a highlighted sidebar target.
  useEffect(() => {
    if (!isGuestMode || isTourDismissed) return;
    if (!currentStep.targetId.startsWith('nav-')) return;

    const el = findVisibleTargetElement(currentStep.targetId);
    if (!el) return;

    const handleTargetClick = () => {
      if (isLast) {
        dismissTour();
      } else {
        setTourStep(safeIndex + 1);
      }
    };

    el.addEventListener('click', handleTargetClick);
    return () => {
      el.removeEventListener('click', handleTargetClick);
    };
  }, [
    currentStep.targetId,
    dismissTour,
    isGuestMode,
    isLast,
    isTourDismissed,
    safeIndex,
    setTourStep,
  ]);

  if (!isGuestMode || isTourDismissed) {
    return null;
  }

  const spotlightRect = targetRect
    ? {
        top: Math.max(0, targetRect.top - SPOTLIGHT_PADDING),
        left: Math.max(0, targetRect.left - SPOTLIGHT_PADDING),
        width: targetRect.width + SPOTLIGHT_PADDING * 2,
        height: targetRect.height + SPOTLIGHT_PADDING * 2,
      }
    : null;

  const placement = computeCoachMarkPosition(
    targetRect,
    viewport.width,
    viewport.height,
    currentStep.targetId,
  );

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-0 z-50 print:hidden"
    >
      {/* Visual Spotlight Cutout Frame Only (pointer-events-none so UI clicks are never blocked) */}
      {spotlightRect ? (
        <div
          data-testid="guest-spotlight-cutout"
          aria-hidden="true"
          style={{
            top: `${spotlightRect.top}px`,
            left: `${spotlightRect.left}px`,
            width: `${spotlightRect.width}px`,
            height: `${spotlightRect.height}px`,
          }}
          className={cn(
            'pointer-events-none fixed z-50 rounded-xl border border-emerald-500/75 shadow-[0_0_0_9999px_rgba(9,9,11,0.78),0_0_24px_rgba(16,185,129,0.22)]',
            !prefersReducedMotion &&
              'transition-[top,left,width,height] duration-200 ease-out',
          )}
        />
      ) : (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-40 bg-[#09090B]/65"
        />
      )}

      {/* Smart Anchored Coach-Mark Popover (interactive surface only) */}
      <aside
        aria-label="Interactive Guest Demo Tour"
        style={
          placement.mode !== 'fallback-bottom'
            ? {
                top: `${placement.top}px`,
                left: `${placement.left}px`,
              }
            : undefined
        }
        className={cn(
          'pointer-events-auto fixed z-[60] w-[340px] max-w-[calc(100vw-2rem)] rounded-2xl border border-zinc-800/90 bg-[#111113]/95 p-4 text-[#FAFAFA] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05),0_24px_48px_-12px_rgba(0,0,0,0.8)] backdrop-blur-md dark:border-white/[0.1]',
          !prefersReducedMotion && 'transition-[top,left] duration-200 ease-out',
          placement.mode === 'fallback-bottom' &&
            'inset-x-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] mx-auto md:bottom-4',
        )}
      >
        {placement.mode === 'anchored-right' && (
          <span
            aria-hidden="true"
            className="absolute top-5 -left-1.5 h-3 w-3 rotate-45 border-b border-l border-zinc-800/90 bg-[#111113]/95 dark:border-white/[0.1]"
          />
        )}

        {/* Top Row: Step Pill, ESC hint & Close */}
        <div className="flex items-center justify-between gap-2">
          <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium uppercase tracking-wider text-emerald-400">
            STEP {safeIndex + 1} OF {GUEST_TOUR_STEPS.length}
          </span>

          <div className="flex items-center gap-2">
            <span className="text-[10px] font-medium text-zinc-500">
              ESC to skip
            </span>
            <button
              type="button"
              onClick={dismissTour}
              aria-label="Close demo tour"
              className="inline-flex cursor-pointer items-center justify-center rounded-md p-1 text-zinc-400 transition-colors hover:bg-white/[0.08] hover:text-[#FAFAFA]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Title & Description */}
        <h3 className="mt-2.5 text-sm font-semibold tracking-[-0.01em] text-[#FAFAFA]">
          {currentStep.title}
        </h3>
        <p className="mt-1 text-xs leading-relaxed text-[#A1A1AA]">
          {currentStep.description}
        </p>

        {/* Segmented Progress Bar */}
        <div
          role="tablist"
          aria-label="Demo walkthrough steps"
          className="mt-3.5 flex items-center gap-1.5"
        >
          {GUEST_TOUR_STEPS.map((step, idx) => {
            const active = idx <= safeIndex;
            return (
              <button
                key={step.id}
                type="button"
                role="tab"
                aria-selected={idx === safeIndex}
                aria-label={`Step ${idx + 1}: ${step.title}`}
                onClick={() => goToStep(idx)}
                className={cn(
                  'h-1.5 flex-1 cursor-pointer rounded-full transition-colors',
                  active ? 'bg-emerald-500' : 'bg-zinc-800 hover:bg-zinc-700',
                )}
              />
            );
          })}
        </div>

        {/* Footer Controls */}
        <div className="mt-4 flex items-center justify-between gap-2 border-t border-white/[0.08] pt-3">
          <button
            type="button"
            onClick={dismissTour}
            className="cursor-pointer text-xs font-medium text-zinc-400 transition-colors hover:text-[#FAFAFA]"
          >
            Skip Tour
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={isFirst}
              onClick={() => goToStep(safeIndex - 1)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ArrowLeft className="h-3 w-3" aria-hidden="true" />
              Previous
            </button>

            {isLast ? (
              <button
                type="button"
                onClick={dismissTour}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-medium text-zinc-950 transition-colors hover:bg-emerald-400"
              >
                Finish Tour
              </button>
            ) : (
              <button
                type="button"
                onClick={() => goToStep(safeIndex + 1)}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-medium text-zinc-950 transition-colors hover:bg-emerald-400"
              >
                Next Step
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
