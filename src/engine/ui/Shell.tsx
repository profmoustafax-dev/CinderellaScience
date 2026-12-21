import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Moon, Sun, Volume2, VolumeX, X } from 'lucide-react';
import { useEngineStore } from '../store/useEngineStore';
import { audioArbitrator, type ActiveAudioState } from '../audio/AudioArbitrator';
import { playTapSfx } from '../audio/sfx';
import { UIGuideOverlay } from './UIGuideOverlay';
import { useDeadEndGuard, useFitGuard, ZoneErrorBoundary } from '../watchdog/Watchdog';
import { safeCommitGate } from '../adaptive/SafeCommitGate';

/**
 * LAW 15, 16, 18 — Strict 100dvh 3-Zone Responsive Shell
 * Zone 1: Top bar (Back/Title + Theme + Mute + permanent 44px `؟` UI Guide orb)
 * Zone 2: Adaptive Central Stage (justify-start with zero top/bottom clipping)
 * Zone 3: Thumb-Zone Action & Navigation Bar (bottom reach, >= 48px targets)
 */

interface ShellProps {
  title: string;
  subtitle?: string;
  showBack?: boolean;
  onBack?: () => void;
  isExamMode?: boolean;
  centerContent?: boolean;
  stageKey: string;
  bottomZone: React.ReactNode;
  children: React.ReactNode;
}

export const Shell: React.FC<ShellProps> = ({
  title,
  subtitle,
  showBack = false,
  onBack,
  isExamMode = false,
  centerContent = false,
  stageKey,
  bottomZone,
  children,
}) => {
  const {
    snapshot,
    packBasePath,
    toggleTheme,
    toggleCoachMute,
    uiGuideOpen,
    setUiGuideOpen,
    activeToast,
    dismissToast,
    activeTermPopover,
    closeTermPopover,
    navigate,
  } = useEngineStore();

  const stageRef = useRef<HTMLDivElement>(null);
  const fitTier = useFitGuard(stageRef, stageKey);
  const deadEnd = useDeadEndGuard(stageKey, () => navigate('#/'));
  const [audioState, setAudioState] = useState<ActiveAudioState>({
    channel: null,
    captionAr: null,
    isPlaying: false,
    isTranscriptFallback: false,
    playbackMode: null,
    progress: 0,
  });

  useEffect(() => {
    return audioArbitrator.subscribe(setAudioState);
  }, []);

  const shellClass =
    fitTier === 'tight'
      ? 'cinderella-shell cinderella-shell-tight'
      : fitTier === 'compact'
        ? 'cinderella-shell cinderella-shell-compact'
        : 'cinderella-shell';

  return (
    <div
      className={shellClass}
      onPointerDown={() => {
        audioArbitrator.unlock();
        safeCommitGate.bumpInputEpoch();
        audioArbitrator.bargeIn();
      }}
    >
      {/* ZONE 1: Top Header Bar */}
      <header className="flex items-center justify-between gap-2 px-3 sm:px-5 py-1.5 min-h-[48px] border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]/95 backdrop-blur-sm">
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
          {showBack && (
            <button
              type="button"
              onPointerDown={() => playTapSfx()}
              onClick={() => (onBack ? onBack() : navigate('#/'))}
              aria-label="رجوع"
              data-guide="ارجعي للشاشة اللي قبلها"
              className="min-w-[40px] min-h-[40px] sm:min-w-[44px] sm:min-h-[44px] rounded-xl flex items-center justify-center text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] tap-tactile shrink-0"
            >
              <ArrowRight className="w-5 h-5" />
            </button>
          )}
          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-bold text-[var(--ink-primary)] truncate leading-tight">
              {title}
            </h1>
            {subtitle && (
              <p className="text-[11px] text-[var(--ink-secondary)] truncate leading-tight mt-0.5">{subtitle}</p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {!isExamMode && (
            <button
              type="button"
              onPointerDown={() => playTapSfx()}
              onClick={toggleCoachMute}
              aria-label={snapshot.preferences.coachMuted ? 'شغّلي صوت نورا' : 'اكتمي صوت نورا'}
              data-guide="اكتمي أو شغّلي صوت نورا في أي وقت"
              className="min-w-[40px] min-h-[40px] sm:min-w-[44px] sm:min-h-[44px] rounded-xl flex items-center justify-center text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] tap-tactile"
            >
              {snapshot.preferences.coachMuted ? (
                <VolumeX className="w-5 h-5 text-[var(--state-retry)]" />
              ) : (
                <Volume2 className="w-5 h-5" />
              )}
            </button>
          )}

          <button
            type="button"
            onPointerDown={() => playTapSfx()}
            onClick={toggleTheme}
            aria-label={snapshot.preferences.theme === 'dark' ? 'الوضع النهاري' : 'الوضع الليلي الهادي'}
            data-guide="بدّلي بين الوضع النهاري والوضع الليلي المريح للعين"
            className="min-w-[40px] min-h-[40px] sm:min-w-[44px] sm:min-h-[44px] rounded-xl flex items-center justify-center text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] tap-tactile"
          >
            {snapshot.preferences.theme === 'dark' ? (
              <Sun className="w-5 h-5 text-[#F2A74B]" />
            ) : (
              <Moon className="w-5 h-5" />
            )}
          </button>

          {/* Permanent 44px Arabic `؟` On-Demand UI Guide Orb (LAW 18) */}
          <button
            type="button"
            onPointerDown={() => playTapSfx()}
            onClick={() => setUiGuideOpen(true)}
            aria-label="دليل الشاشة"
            data-guide="دوسي هنا في أي وقت عشان أشرحلك أزرار الشاشة دي"
            className="min-w-[40px] min-h-[40px] sm:min-w-[44px] sm:min-h-[44px] rounded-full flex items-center justify-center bg-[var(--brand-primary-soft)] text-[var(--brand-primary)] font-extrabold text-lg leading-none border border-[var(--brand-primary)]/25 tap-tactile"
          >
            <span aria-hidden="true">؟</span>
          </button>
        </div>
      </header>

      {/* ZONE 2: Adaptive Central Stage — justify-start prevents any top clipping on portrait phones */}
      <main
        ref={stageRef}
        className="stage-scroll-area relative min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain px-3 sm:px-5 py-1.5 sm:py-2 flex flex-col items-center justify-start"
      >
        <div className={`stage-fit-content w-full max-w-2xl py-0.5 ${centerContent ? 'my-auto' : ''}`}>
          <ZoneErrorBoundary zone="Stage" fallbackLabelAr="حصل عطل بسيط في العرض — كل مذاكرتك محفوظة بأمان.">
            {children}
          </ZoneErrorBoundary>
        </div>

        {/* Non-blocking 2-3s Voice Coach Caption Bar */}
        {audioState.captionAr && audioState.channel !== 'deep' && (
          <div
            role="status"
            className="pointer-events-none fixed bottom-20 inset-x-4 z-[60] max-w-md mx-auto rounded-2xl bg-[var(--ink-primary)] text-[var(--bg-canvas)] px-4 py-2 text-xs sm:text-sm font-medium text-center shadow-lg"
          >
            {audioState.captionAr}
          </div>
        )}

        {/* Subtle Non-Modal T1 Adaptive Reason Toast */}
        {activeToast && (
          <div
            role="status"
            className="absolute top-2 inset-x-4 max-w-md mx-auto rounded-2xl bg-[var(--bg-surface)] border border-[var(--brand-primary)]/30 px-3.5 py-2.5 shadow-lg flex items-center justify-between gap-2"
          >
            <span className="text-xs font-semibold text-[var(--ink-primary)]">{activeToast.textAr}</span>
            <div className="flex items-center gap-1 shrink-0">
              {activeToast.undoAction && (
                <button
                  type="button"
                  onClick={() => {
                    activeToast.undoAction?.();
                    dismissToast();
                  }}
                  className="px-2.5 py-1 rounded-lg bg-[var(--brand-primary-soft)] text-[var(--brand-primary)] text-xs font-bold"
                >
                  تراجع
                </button>
              )}
              <button
                type="button"
                onClick={dismissToast}
                aria-label="إغلاق التنبيه"
                className="p-1 text-[var(--ink-secondary)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Watchdog Fault #12: Dead-End Screen Recovery */}
        {deadEnd && (
          <div className="absolute inset-0 bg-[var(--bg-canvas)]/90 flex items-center justify-center p-4">
            <button
              type="button"
              onClick={() => navigate('#/')}
              className="min-h-[52px] px-6 rounded-2xl bg-[var(--brand-primary)] text-white font-bold text-sm"
            >
              رجّعيني للرئيسية
            </button>
          </div>
        )}
      </main>

      {/* ZONE 3: Bottom Thumb-Zone Action & Navigation Bar */}
      <footer className="flex items-center justify-center px-3 sm:px-5 py-2 border-t border-[var(--border-hairline)] bg-[var(--bg-surface)]/95">
        <div className="w-full max-w-2xl min-w-0">{bottomZone}</div>
      </footer>

      {/* On-Tap Verbatim English Term Arabic Gloss Popover (LAW 04 Visual Anchor Law) */}
      {activeTermPopover && (
        <div
          className="fixed inset-0 z-40 bg-black/40 flex items-end justify-center p-3 sm:p-4"
          onClick={closeTermPopover}
        >
          <div
            className="surface-card w-full max-w-md max-h-[82dvh] overflow-y-auto p-4 space-y-2"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <bdi dir="ltr" lang="en" translate="no" className="text-lg font-extrabold text-[var(--brand-primary)] truncate">
                  {activeTermPopover.v}
                </bdi>
                {!isExamMode && (
                  <button
                    type="button"
                    onClick={() => {
                      playTapSfx();
                      void audioArbitrator.playTermPronunciation(
                        activeTermPopover.v,
                        activeTermPopover.extra?.audioSrc
                          ? `${packBasePath}/${activeTermPopover.extra.audioSrc}`
                          : undefined
                      );
                    }}
                    aria-label="اسمعي النطق"
                    className="min-h-[36px] px-2.5 rounded-xl bg-[var(--brand-primary)] text-white text-xs font-bold flex items-center gap-1 tap-tactile shrink-0"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    اسمعي النطق
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={closeTermPopover}
                aria-label="اقفلي المعنى"
                className="min-w-[40px] min-h-[40px] rounded-xl bg-[var(--bg-subtle)] flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-base font-bold text-[var(--ink-primary)]">{activeTermPopover.arGloss}</p>
            {activeTermPopover.extra?.simpleExplainAr && (
              <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                {activeTermPopover.extra.simpleExplainAr}
              </p>
            )}
            {activeTermPopover.extra?.phoneticHintAr && (
              <p className="text-xs text-[var(--brand-rose)] font-semibold">
                النطق: {activeTermPopover.extra.phoneticHintAr}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Permanent On-Demand UI Guide Overlay */}
      <UIGuideOverlay
        open={uiGuideOpen}
        onClose={() => setUiGuideOpen(false)}
        isExamMode={isExamMode}
      />
    </div>
  );
};
