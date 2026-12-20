import React, { Component, useEffect, useState, type ReactNode } from 'react';
import { workerClient } from '../workers/workerClient';

/**
 * LAW 24 — Deterministic Self-Healing Watchdog Layer (<= 300 lines, 100% Offline)
 * - Granular per-zone Error Boundaries (Visual, Math, Audio, ExamInput, Stage)
 * - ResizeObserver Fit-Guard (steps down compact density <= 10% on tight screens)
 * - Dead-End Screen Guard (injects safe Home/Back control if no interactive element for 3s)
 */

interface BoundaryProps {
  zone: 'Visual' | 'Math' | 'Audio' | 'ExamInput' | 'Stage';
  fallbackLabelAr: string;
  children: ReactNode;
}

interface BoundaryState {
  hasError: boolean;
}

export class ZoneErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  public state: BoundaryState = { hasError: false };

  public static getDerivedStateFromError(): BoundaryState {
    return { hasError: true };
  }

  public componentDidCatch(error: Error): void {
    void workerClient.logBreadcrumb(
      `ZONE_CRASH_${this.props.zone.toUpperCase()}`,
      window.location.hash || '#/',
      error.message || 'Unknown render fault'
    );
  }

  public render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="rounded-2xl border border-[var(--state-retry)] bg-[var(--state-retry-soft)] p-3 text-center">
          <p className="text-sm font-semibold text-[var(--ink-primary)]">
            {this.props.fallbackLabelAr}
          </p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false })}
            className="mt-2 min-h-[40px] px-4 rounded-xl bg-[var(--bg-surface)] text-xs font-bold text-[var(--brand-primary)] border border-[var(--border-hairline)]"
          >
            إعادة المحاولة
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export function useFitGuard(ref: React.RefObject<HTMLElement | null>, keyId: string): 'normal' | 'compact' | 'tight' {
  const [tier, setTier] = useState<'normal' | 'compact' | 'tight'>('normal');

  useEffect(() => {
    setTier('normal');
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;

    const check = () => {
      if (!el) return;
      const overflow = el.scrollHeight - el.clientHeight;
      if (overflow > 36) {
        setTier('tight');
        void workerClient.logBreadcrumb('FIT_FAIL', keyId, `overflow=${overflow}px`);
      } else if (overflow > 8) {
        setTier('compact');
      } else {
        setTier('normal');
      }
    };

    const ro = new ResizeObserver(check);
    ro.observe(el);
    const t = window.setTimeout(check, 80);
    return () => {
      ro.disconnect();
      window.clearTimeout(t);
    };
  }, [ref, keyId]);

  return tier;
}

export function useDeadEndGuard(route: string, onRecover: () => void): boolean {
  const [deadEnd, setDeadEnd] = useState(false);

  useEffect(() => {
    setDeadEnd(false);
    const timer = window.setTimeout(() => {
      const enabledControls = document.querySelectorAll(
        'button:not([disabled]), a[href], input:not([disabled]), [role="button"]'
      );
      // Exclude panic button alone
      if (enabledControls.length <= 1) {
        setDeadEnd(true);
        void workerClient.logBreadcrumb('DEAD_END_SCREEN', route, 'No interactive controls found for 3s');
      }
    }, 3200);
    return () => window.clearTimeout(timer);
  }, [route, onRecover]);

  return deadEnd;
}
