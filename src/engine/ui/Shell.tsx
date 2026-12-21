import React, { useEffect, useState } from 'react';
import { ArrowRight, HelpCircle, Loader2, Moon, Sparkles, Sun, Volume2, VolumeX, X } from 'lucide-react';
import { useEngineStore } from '../store/useEngineStore';
import { audioArbitrator, type ActiveAudioState } from '../audio/AudioArbitrator';
import { playTapSfx } from '../audio/sfx';
import { UIGuideOverlay } from './UIGuideOverlay';
import { AICoachSheet } from './AICoachSheet';
import { useDeadEndGuard, ZoneErrorBoundary } from '../watchdog/Watchdog';
import { safeCommitGate } from '../adaptive/SafeCommitGate';

/**
 * Fluid Auto-Fit Responsive Shell (Portrait Mobile First + Native 2-Finger Pinch-to-Zoom)
 * - Sticky top header (Back/Title + permanently anchored AI Coach ✨ + Mute + Theme + Guide ?)
 * - Flexible auto-fitting main stage (zero clipped buttons, zero rigid fixed overflow locks)
 * - Sticky bottom action & navigation bar (>= 48px touch targets)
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
    toggleTheme,
    toggleCoachMute,
    uiGuideOpen,
    setUiGuideOpen,
    setAiCoachOpen,
    aiCoachHasNewInsight,
    aiCoachLoading,
    activeToast,
    dismissToast,
    activeTermPopover,
    closeTermPopover,
    navigate,
  } = useEngineStore();

  const deadEnd = useDeadEndGuard(stageKey, () => navigate('#/'));
  const [audioState, setAudioState] = useState<ActiveAudioState>({
    channel: null,
    captionAr: null,
    isLoading: false,
    isPlaying: false,
    readyToTapPlay: false,
    isTranscriptFallback: false,
    playbackMode: null,
    progress: 0,
  });

  useEffect(() => {
    return audioArbitrator.subscribe(setAudioState);
  }, []);

  // Scroll smoothly to top when changing views/cards
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [stageKey]);

  // Passive first-gesture audio unlock without interfering with child taps or pinch-to-zoom
  useEffect(() => {
    const unlockOnce = () => {
      audioArbitrator.unlock();
      safeCommitGate.bumpInputEpoch();
    };
    window.addEventListener('pointerdown', unlockOnce, { passive: true });
    return () => window.removeEventListener('pointerdown', unlockOnce);
  }, []);

  return (
    <div className="cinderella-shell w-full max-w-[100vw] overflow-x-clip min-h-[100dvh] flex flex-col">
      {/* ZONE 1: Sticky Top Header Bar */}
      <header className="sticky top-0 z-30 w-full max-w-full min-w-0 flex items-center justify-between gap-1.5 px-2.5 sm:px-5 py-2 min-h-[52px] border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]/95 backdrop-blur-sm">
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
          {showBack && (
            <button
              type="button"
              onClick={() => {
                playTapSfx();
                if (onBack) onBack();
                else navigate('#/');
              }}
              aria-label="Back"
              data-guide="ارجعي للشاشة اللي قبلها"
              className="min-w-[38px] min-h-[38px] sm:min-w-[44px] sm:min-h-[44px] rounded-xl flex items-center justify-center text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] tap-tactile shrink-0"
            >
              <ArrowRight className="w-5 h-5" />
            </button>
          )}
          <div className="min-w-0">
            <h1 dir="ltr" className="text-xs sm:text-base font-extrabold text-[var(--ink-primary)] truncate leading-tight text-start">
              {title}
            </h1>
            {subtitle && (
              <p dir="ltr" className="text-[10.5px] text-[var(--ink-secondary)] truncate leading-tight mt-0.5 text-start">
                {subtitle}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0" dir="ltr">
          {!isExamMode && (
            <button
              type="button"
              onClick={() => {
                playTapSfx();
                setAiCoachOpen(true);
              }}
              aria-label="AI Coach"
              data-guide="افتحي AI Coach عشان يشخص أضعف نقطة عندك ويجهّز لك أسئلة تدريب مخصوصة"
              className="relative min-h-[36px] sm:min-h-[40px] px-2.5 rounded-xl bg-gradient-to-r from-[var(--brand-primary)] to-[#8B7BFF] text-white text-[11px] sm:text-xs font-extrabold flex items-center gap-1 shadow-xs tap-tactile"
            >
              {aiCoachLoading ? (
                <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>AI Coach ✨</span>
              {aiCoachHasNewInsight && (
                <span
                  aria-hidden="true"
                  className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-[#F2A74B] ring-2 ring-[var(--bg-surface)]"
                />
              )}
            </button>
          )}

          {!isExamMode && (
            <button
              type="button"
              onClick={() => {
                playTapSfx();
                toggleCoachMute();
              }}
              aria-label={snapshot.preferences.coachMuted ? 'Unmute Nora' : 'Mute Nora'}
              data-guide="اكتمي أو شغّلي صوت نورا في أي وقت"
              className="min-w-[36px] min-h-[36px] sm:min-w-[40px] sm:min-h-[40px] rounded-xl flex items-center justify-center text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] tap-tactile"
            >
              {snapshot.preferences.coachMuted ? (
                <VolumeX className="w-4.5 h-4.5 text-[var(--state-retry)]" />
              ) : (
                <Volume2 className="w-4.5 h-4.5" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              playTapSfx();
              toggleTheme();
            }}
            aria-label={snapshot.preferences.theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
            data-guide="بدّلي بين الوضع النهاري والوضع الليلي المريح للعين"
            className="min-w-[36px] min-h-[36px] sm:min-w-[40px] sm:min-h-[40px] rounded-xl flex items-center justify-center text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] tap-tactile"
          >
            {snapshot.preferences.theme === 'dark' ? (
              <Sun className="w-4.5 h-4.5 text-[#F2A74B]" />
            ) : (
              <Moon className="w-4.5 h-4.5" />
            )}
          </button>

          {/* Permanent On-Demand UI Guide Button */}
          <button
            type="button"
            onClick={() => {
              playTapSfx();
              setUiGuideOpen(true);
            }}
            aria-label="Guide"
            data-guide="دوسي هنا في أي وقت عشان أشرحلك أزرار الشاشة دي"
            className="min-w-[36px] min-h-[36px] sm:min-w-[40px] sm:min-h-[40px] px-2 rounded-xl flex items-center justify-center gap-0.5 bg-[var(--brand-primary-soft)] text-[var(--brand-primary)] font-extrabold text-xs leading-none border border-[var(--brand-primary)]/25 tap-tactile"
          >
            <HelpCircle className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">Guide</span>
          </button>
        </div>
      </header>

      {/* ZONE 2: Flexible Auto-Fitting Central Stage (Zero Clipped Content, Full Native Pinch-to-Zoom) */}
      <main className="stage-scroll-area relative flex-1 w-full max-w-full min-w-0 px-3 sm:px-5 py-2.5 sm:py-3 flex flex-col items-center justify-start">
        <div className={`stage-fit-content w-full max-w-2xl min-w-0 py-0.5 ${centerContent ? 'my-auto' : ''}`}>
          <ZoneErrorBoundary zone="Stage" fallbackLabelAr="حصل عطل بسيط في العرض — كل مذاكرتك محفوظة بأمان.">
            {children}
          </ZoneErrorBoundary>
        </div>

        {/* Non-blocking Voice Coach Caption Bar */}
        {audioState.captionAr && audioState.channel !== 'deep' && (
          <div
            role="status"
            className="pointer-events-none fixed bottom-20 inset-x-4 z-[60] max-w-md mx-auto rounded-2xl bg-[var(--ink-primary)] text-[var(--bg-canvas)] px-4 py-2 text-xs sm:text-sm font-medium text-center shadow-lg"
          >
            {audioState.captionAr}
          </div>
        )}

        {/* Subtle Non-Modal Adaptive Toast */}
        {activeToast && (
          <div
            role="status"
            className="fixed top-16 inset-x-4 z-[55] max-w-md mx-auto rounded-2xl bg-[var(--bg-surface)] border border-[var(--brand-primary)]/35 px-3.5 py-2.5 shadow-lg flex items-center justify-between gap-2"
          >
            <span className="text-xs font-semibold text-[var(--ink-primary)]">{activeToast.textAr}</span>
            <div className="flex items-center gap-1 shrink-0" dir="ltr">
              {activeToast.undoAction && (
                <button
                  type="button"
                  onClick={() => {
                    activeToast.undoAction?.();
                    dismissToast();
                  }}
                  className="px-2.5 py-1 rounded-lg bg-[var(--brand-primary-soft)] text-[var(--brand-primary)] text-xs font-bold"
                >
                  Undo
                </button>
              )}
              <button
                type="button"
                onClick={dismissToast}
                aria-label="Close notification"
                className="p-1 text-[var(--ink-secondary)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Dead-End Screen Recovery */}
        {deadEnd && (
          <div className="fixed inset-0 z-40 bg-[var(--bg-canvas)]/90 flex items-center justify-center p-4">
            <button
              type="button"
              onClick={() => navigate('#/')}
              className="min-h-[52px] px-6 rounded-2xl bg-[var(--brand-primary)] text-white font-bold text-sm"
            >
              Return Home
            </button>
          </div>
        )}
      </main>

      {/* ZONE 3: Sticky Bottom Thumb-Zone Action & Navigation Bar */}
      <footer className="sticky bottom-0 z-30 w-full max-w-full min-w-0 flex items-center justify-center px-3 sm:px-5 py-2 border-t border-[var(--border-hairline)] bg-[var(--bg-surface)]/95 backdrop-blur-sm">
        <div className="w-full max-w-2xl min-w-0">{bottomZone}</div>
      </footer>

      {/* On-Tap Verbatim English Term Arabic Gloss Popover */}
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
                    dir="ltr"
                    onClick={() => {
                      playTapSfx();
                      void audioArbitrator.playTermPronunciation(activeTermPopover.v);
                    }}
                    aria-label="Listen to pronunciation"
                    className="min-h-[36px] px-2.5 rounded-xl bg-[var(--brand-primary)] text-white text-xs font-bold flex items-center gap-1 tap-tactile shrink-0"
                  >
                    {audioState.isLoading && audioState.channel === 'guide' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5" />
                    )}
                    {audioState.isLoading && audioState.channel === 'guide' ? 'Loading...' : 'Listen'}
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={closeTermPopover}
                aria-label="Close meaning"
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

      {/* Persistent Real-Time Adaptive AI Excellence Coach Sheet */}
      {!isExamMode && <AICoachSheet />}
    </div>
  );
};
