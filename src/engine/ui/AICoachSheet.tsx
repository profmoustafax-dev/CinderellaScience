import React, { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, Loader2, RefreshCw, Sparkles, Volume2, X, Zap } from 'lucide-react';
import { useEngineStore } from '../store/useEngineStore';
import { audioArbitrator, type ActiveAudioState } from '../audio/AudioArbitrator';
import { playTapSfx } from '../audio/sfx';

export const AICoachSheet: React.FC = () => {
  const {
    aiCoachOpen,
    setAiCoachOpen,
    aiCoachPlan,
    aiCoachLoading,
    aiInjectedDrills,
    triggerAiCoach,
    navigate,
  } = useEngineStore();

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

  useEffect(() => audioArbitrator.subscribe(setAudioState), []);

  if (!aiCoachOpen || !aiCoachPlan) return null;

  const isListeningCoach = audioState.channel === 'guide' && audioState.isPlaying;
  const isLoadingVoice = audioState.channel === 'guide' && audioState.isLoading;
  const isTapToPlayCoach = audioState.channel === 'guide' && audioState.readyToTapPlay;

  const handleListenAdvice = () => {
    playTapSfx();
    if (isTapToPlayCoach) {
      void audioArbitrator.resumePendingPlayback();
      return;
    }
    if (isListeningCoach || isLoadingVoice) {
      audioArbitrator.stopAll();
      return;
    }
    const text = `${aiCoachPlan.headlineAr}. ${aiCoachPlan.adviceAr}`;
    void audioArbitrator.speakTextAr(text);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="AI Coach"
      onClick={() => {
        playTapSfx();
        setAiCoachOpen(false);
      }}
      className="fixed inset-0 z-[65] bg-black/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-2.5 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[86dvh] rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-[var(--border-hairline)] flex items-center justify-between gap-2 shrink-0 bg-gradient-to-l from-[var(--brand-primary-soft)] to-transparent">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-[var(--brand-primary)] text-white flex items-center justify-center shrink-0 shadow-xs">
              <Sparkles className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5" dir="ltr">
                <h2 className="text-sm font-extrabold text-[var(--ink-primary)]">AI Coach ✨</h2>
                <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-[var(--bg-subtle)] text-[var(--brand-primary)]">
                  {aiCoachLoading
                    ? 'Analyzing...'
                    : aiCoachPlan.source === 'gemini-live'
                      ? 'Live AI Coach'
                      : 'Local Adaptive'}
                </span>
              </div>
              <p className="text-[11px] text-[var(--ink-secondary)]">
                تشخيص ذكي لحظي + أسئلة تدريب مخصوصة على نقط ضعفك
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0" dir="ltr">
            <button
              type="button"
              onClick={() => {
                playTapSfx();
                void triggerAiCoach('on_demand', { force: true, mode: 'deep_diagnosis' });
              }}
              aria-label="Refresh Analysis"
              title="Refresh Analysis"
              className="min-w-[40px] min-h-[40px] rounded-xl bg-[var(--bg-subtle)] text-[var(--ink-secondary)] flex items-center justify-center tap-tactile"
            >
              <RefreshCw className={`w-4 h-4 ${aiCoachLoading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => {
                playTapSfx();
                setAiCoachOpen(false);
              }}
              aria-label="Close AI Coach"
              className="min-w-[40px] min-h-[40px] rounded-xl bg-[var(--bg-subtle)] text-[var(--ink-primary)] flex items-center justify-center tap-tactile"
            >
              <X className="w-4.5 h-4.5" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 flex flex-col gap-3">
          {/* Quick Telemetry Strip */}
          <div className="grid grid-cols-3 gap-2 text-center" dir="ltr">
            <div className="rounded-2xl bg-[var(--bg-subtle)] px-2 py-2">
              <div className="text-base font-extrabold text-[var(--brand-primary)] tabular-nums">
                {aiCoachPlan.telemetry.masteryPct}%
              </div>
              <div className="text-[10px] font-bold text-[var(--ink-secondary)]">Mastery</div>
            </div>
            <div className="rounded-2xl bg-[var(--bg-subtle)] px-2 py-2">
              <div className="text-base font-extrabold text-[var(--state-mastery)] tabular-nums">
                {aiCoachPlan.telemetry.completedLessons}/{aiCoachPlan.telemetry.totalLessons}
              </div>
              <div className="text-[10px] font-bold text-[var(--ink-secondary)]">Lessons</div>
            </div>
            <div className="rounded-2xl bg-[var(--bg-subtle)] px-2 py-2">
              <div className="text-base font-extrabold text-[var(--brand-rose)] tabular-nums">
                {aiCoachPlan.telemetry.lastExamPct !== null ? `${aiCoachPlan.telemetry.lastExamPct}%` : '--'}
              </div>
              <div className="text-[10px] font-bold text-[var(--ink-secondary)]">Last Exam</div>
            </div>
          </div>

          {/* Warm Cairo Egyptian Arabic Diagnosis + 1-Tap Listen */}
          <div className="rounded-2xl bg-[var(--brand-primary-soft)]/60 border border-[var(--brand-primary)]/25 p-3.5 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <p className="text-sm font-extrabold text-[var(--ink-primary)] leading-snug">
                {aiCoachPlan.headlineAr}
              </p>
              <button
                type="button"
                dir="ltr"
                onClick={handleListenAdvice}
                className="shrink-0 min-h-[34px] px-2.5 rounded-xl bg-[var(--brand-primary)] text-white text-[11px] font-bold flex items-center gap-1 tap-tactile"
              >
                {isLoadingVoice ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Volume2 className={`w-3.5 h-3.5 ${isListeningCoach ? 'animate-pulse' : ''}`} />
                )}
                {isTapToPlayCoach
                  ? '▶ Tap to Play'
                  : isLoadingVoice
                    ? 'Loading...'
                    : isListeningCoach
                      ? 'Stop'
                      : 'Listen'}
              </button>
            </div>
            <p className="text-xs sm:text-sm text-[var(--ink-primary)]/90 leading-relaxed">
              {aiCoachPlan.adviceAr}
            </p>
          </div>

          {/* Real Autonomous Adaptation: Tailored AI Drills Injected into Practice Queue */}
          {aiInjectedDrills.length > 0 && (
            <div className="rounded-2xl bg-[var(--state-mastery-soft)] border border-[var(--state-mastery)]/35 p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2" dir="ltr">
                <span className="text-xs font-extrabold text-[var(--state-mastery)] flex items-center gap-1.5">
                  <Zap className="w-4 h-4" />
                  {aiInjectedDrills.length} Tailored AI Drills Ready
                </span>
                <span className="text-[10px] font-bold text-[var(--ink-secondary)]">Auto-injected</span>
              </div>
              <p className="text-xs text-[var(--ink-primary)] leading-relaxed">
                جهّزتلك {aiInjectedDrills.length} أسئلة جديدة مخصوصة على أضعف نقطة عندك واتضافوا أوتوماتيك في جولة التدريب بتاعتك!
              </p>
              <button
                type="button"
                dir="ltr"
                onClick={() => {
                  playTapSfx();
                  setAiCoachOpen(false);
                  navigate('#/practice/ai-drills');
                }}
                className="w-full min-h-[44px] rounded-xl bg-[var(--state-mastery)] text-white text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1.5 tap-tactile"
              >
                <Zap className="w-4 h-4" />
                <span>Start AI Targeted Drills ({aiInjectedDrills.length})</span>
              </button>
            </div>
          )}

          {/* 3-Step Roadmap to 90%+ Excellence */}
          <div className="rounded-2xl bg-[var(--bg-subtle)]/70 border border-[var(--border-hairline)] p-3">
            <div className="text-[11px] font-extrabold text-[var(--ink-secondary)] mb-2" dir="ltr">
              Roadmap to 90%+ Excellence
            </div>
            <div className="flex flex-col gap-1.5">
              {aiCoachPlan.roadmapAr.map((step, i) => (
                <div key={i} className="flex items-start gap-2 text-xs text-[var(--ink-primary)] leading-relaxed">
                  <CheckCircle2 className="w-4 h-4 text-[var(--state-mastery)] shrink-0 mt-0.5" />
                  <span>{step}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Bottom 1-Tap Recommended Action CTA */}
        <div className="p-3 border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] shrink-0 flex flex-col gap-1.5">
          <p className="text-[11px] text-[var(--ink-secondary)] text-center">
            {aiCoachPlan.recommendedAction.reasonAr}
          </p>
          <button
            type="button"
            dir="ltr"
            onClick={() => {
              playTapSfx();
              setAiCoachOpen(false);
              navigate(aiCoachPlan.recommendedAction.route);
            }}
            className="w-full min-h-[48px] rounded-2xl bg-[var(--brand-primary)] text-white text-sm font-extrabold flex items-center justify-center gap-2 shadow-md tap-tactile"
          >
            <Sparkles className="w-4 h-4" />
            <span>{aiCoachPlan.recommendedAction.labelEn}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
