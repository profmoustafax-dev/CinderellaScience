import React, { useEffect, useState } from 'react';
import { BookOpen, CheckCircle2, FileText, Headphones, RefreshCw, Volume2, X } from 'lucide-react';
import { Shell } from './Shell';
import { useEngineStore } from '../store/useEngineStore';
import { RichText } from '../bidi/RichText';
import { VisualAnchor } from '../visuals/VisualAnchor';
import { audioArbitrator, type ActiveAudioState } from '../audio/AudioArbitrator';
import { sfxEngine, playTapSfx } from '../audio/sfx';
import { ZoneErrorBoundary } from '../watchdog/Watchdog';
import type { AtomicCard } from '../types';

/**
 * LAW 01, 02, 04, 05, 06 — Zero-Scroll Atomic Lesson Stage
 * - One atomic concept per card (<= 30 AR words)
 * - Purposeful visual primitive / SVG + mandatory retrieval micro-check
 * - Deep Audio trigger + Synchronized Rich Transcript sheet
 * - 1-tap "اشرحيها بطريقة تانية" cycling 2 pre-authored offline alternates (altCardIds)
 */

interface LessonStageProps {
  unitId: string;
  lessonId: string;
}

export const LessonStage: React.FC<LessonStageProps> = ({ unitId, lessonId }) => {
  const {
    units,
    packBasePath,
    markCardCompleted,
    navigate,
    openTermPopover,
    showToast,
  } = useEngineStore();

  const unit = units[unitId];
  const lesson = unit?.lessons.find((l) => l.lessonId === lessonId);
  const [cardIdx, setCardIdx] = useState(0);
  const [altStep, setAltStep] = useState<0 | 1 | 2>(0);
  const [selectedChoice, setSelectedChoice] = useState<string | null>(null);
  const [sliderVal, setSliderVal] = useState<number>(0);
  const [checkPassed, setCheckPassed] = useState(false);
  const [checkFeedback, setCheckFeedback] = useState<string | null>(null);
  const [showTranscript, setShowTranscript] = useState(false);
  const [audioState, setAudioState] = useState<ActiveAudioState>({
    channel: null,
    captionAr: null,
    isPlaying: false,
    isTranscriptFallback: false,
    playbackMode: null,
    progress: 0,
  });

  useEffect(() => audioArbitrator.subscribe(setAudioState), []);

  useEffect(() => {
    setCardIdx(0);
    setAltStep(0);
  }, [lessonId]);

  const baseCard: AtomicCard | undefined = lesson?.cards[cardIdx];
  const activeCard: AtomicCard | undefined = (() => {
    if (!baseCard || !lesson) return undefined;
    if (altStep === 0) return baseCard;
    const altId = baseCard.altCardIds[altStep - 1];
    return lesson.altCards[altId] ?? baseCard;
  })();

  useEffect(() => {
    setSelectedChoice(null);
    setCheckPassed(false);
    setCheckFeedback(null);
    setShowTranscript(false);
    setSliderVal(activeCard?.microCheck.min ?? 0);
    audioArbitrator.notifyCardEntered();
    audioArbitrator.stopAll();
  }, [activeCard?.cardId]);

  if (!lesson || !activeCard) {
    return (
      <Shell
        title="الدرس مش موجود دلوقتي"
        showBack
        centerContent
        stageKey="lesson-missing"
        bottomZone={
          <button
            type="button"
            onClick={() => navigate('#/')}
            className="w-full min-h-[52px] rounded-2xl bg-[var(--brand-primary)] text-white font-bold"
          >
            ارجعي للرئيسية
          </button>
        }
      >
        <p className="text-center text-sm text-[var(--ink-secondary)]">مش لاقيين الدرس ده دلوقتي يا سندريلا.</p>
      </Shell>
    );
  }

  const isDeepPlaying = audioState.channel === 'deep' && audioState.isPlaying;

  const handlePlayDeepAudio = () => {
    playTapSfx();
    if (isDeepPlaying) {
      audioArbitrator.stopAll();
      return;
    }
    setShowTranscript(true);
    void audioArbitrator.playDeepExplanation({
      src: `${packBasePath}/${activeCard.deepAudio.src}`,
      durationSec: activeCard.deepAudio.durationSec,
      captionAr: 'شرح نورا الصوتي المفصّل',
      speechAr: activeCard.deepAudio.speechAr,
      transcript: activeCard.deepAudio.transcript,
    });
  };

  const handleCycleAlt = () => {
    playTapSfx();
    const next = ((altStep + 1) % 3) as 0 | 1 | 2;
    setAltStep(next);
    showToast(
      next === 0
        ? 'رجعنا للشرح الأساسي.'
        : `جربنا طريقة شرح تانية رقم ${next} — أوفلاين بالكامل!`
    );
  };

  const handleChoiceTap = (choiceId: string) => {
    playTapSfx();
    setSelectedChoice(choiceId);
    const ch = activeCard.microCheck.choices?.find((c) => c.id === choiceId);
    if (!ch) return;

    if (activeCard.microCheck.kind === 'confidence_wrap' || ch.isCorrect) {
      sfxEngine.playCorrect();
      setCheckPassed(true);
      setCheckFeedback(ch.feedbackAr ?? 'برافو عليكِ! الفكرة ثبتت صح.');
    } else {
      sfxEngine.playRetry();
      setCheckPassed(false);
      setCheckFeedback(
        ch.feedbackAr ?? 'قربتي جداً يا سندريلا! جربي الاختيار التاني أو اسمعي شرح نورا.'
      );
    }
  };

  const handleSliderSubmit = () => {
    const target = activeCard.microCheck.targetValue ?? 0;
    if (Math.abs(sliderVal - target) <= 0.5) {
      sfxEngine.playCorrect();
      setCheckPassed(true);
      setCheckFeedback('مظبوط ١٠٠٪!');
    } else {
      sfxEngine.playRetry();
      setCheckFeedback('قربتي! حركي المؤشر شوية وجربي تاني.');
    }
  };

  const handleNext = () => {
    playTapSfx();
    markCardCompleted(baseCard!.cardId, lesson.lessonId, lesson.cards.length);
    if (cardIdx + 1 < lesson.cards.length) {
      setAltStep(0);
      setCardIdx((i) => i + 1);
    } else {
      sfxEngine.playMastery();
      navigate(`#/practice/${lesson.lessonId}`);
    }
  };

  const compoundBadge = activeCard.compound
    ? activeCard.compound.role === 'OVERVIEW'
      ? 'خريطة الصورة الكاملة'
      : activeCard.compound.role === 'SYNTHESIS'
        ? 'تجميع الصورة الكاملة'
        : `الجزء ${activeCard.compound.index ?? 1} من ${activeCard.compound.total}`
    : null;

  return (
    <Shell
      title={lesson.officialTitleVerbatim}
      subtitle={`صفحة ${activeCard.sourcePage} · كارت ${cardIdx + 1} من ${lesson.cards.length}${compoundBadge ? ` · ${compoundBadge}` : ''}`}
      showBack
      stageKey={`lesson-${activeCard.cardId}`}
      bottomZone={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onPointerDown={() => playTapSfx()}
            onClick={handleCycleAlt}
            data-guide="يعرضلك شرح تاني بنفس الفكرة ومثال مختلف 100% أوفلاين"
            className="min-h-[50px] px-3.5 rounded-2xl bg-[var(--bg-subtle)] text-[var(--ink-primary)] font-bold text-xs flex items-center gap-1.5 tap-tactile shrink-0"
          >
            <RefreshCw className="w-4 h-4 text-[var(--brand-primary)]" />
            طريقة تانية
          </button>

          <button
            type="button"
            disabled={!checkPassed}
            onPointerDown={() => playTapSfx()}
            onClick={handleNext}
            data-guide="حلّي التأكيد السريع فوق وبعدين دوسي هنا عشان تروحي للكارت اللي بعده"
            className={`flex-1 min-h-[50px] rounded-2xl font-bold text-sm flex items-center justify-center gap-2 tap-tactile ${
              checkPassed
                ? 'bg-[var(--brand-primary)] text-white'
                : 'bg-[var(--bg-subtle)] text-[var(--ink-secondary)] opacity-60'
            }`}
          >
            {cardIdx + 1 === lesson.cards.length ? 'ابدئي تدريب الدرس' : 'الكارت اللي بعده'}
          </button>
        </div>
      }
    >
      <div className="w-full space-y-2">
        {/* Progress bar */}
        <div className="h-1.5 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden">
          <div
            className="h-full bg-[var(--brand-primary)] transition-all duration-200"
            style={{ width: `${((cardIdx + 1) / lesson.cards.length) * 100}%` }}
          />
        </div>

        {/* Atomic Card Main Surface */}
        <div className="surface-card p-[var(--card-pad,0.875rem)] space-y-2">
          <div className="flex items-start justify-between gap-2">
            <h2 className="text-[15px] sm:text-lg font-extrabold text-[var(--ink-primary)] text-balance leading-snug min-w-0">
              <RichText spans={activeCard.title} onTermTap={openTermPopover} />
            </h2>
            <button
              type="button"
              onPointerDown={() => playTapSfx()}
              onClick={handlePlayDeepAudio}
              data-guide="اسمعي شرح نورا العميق بالعامية المصرية مع مثال وتنبيه امتحان"
              className="shrink-0 min-h-[38px] px-2.5 sm:px-3 rounded-xl bg-[var(--brand-primary)] text-white text-xs font-bold flex items-center gap-1.5 tap-tactile"
            >
              <Headphones className="w-4 h-4" />
              {isDeepPlaying ? 'إيقاف الشرح' : 'اسمعي الشرح'}
            </button>
          </div>

          <ZoneErrorBoundary zone="Visual" fallbackLabelAr="الرسم التوضيحي مش متاح مؤقتاً.">
            <VisualAnchor
              primitive={activeCard.visual.primitive}
              params={activeCard.visual.params}
              svgAsset={activeCard.visual.svgAsset}
              imageAsset={activeCard.visual.imageAsset}
              packBasePath={packBasePath}
              zoomable={activeCard.visual.zoomable}
              altAr={activeCard.visual.altAr}
            />
          </ZoneErrorBoundary>

          <p className="text-[13.5px] sm:text-[15px] text-[var(--ink-primary)] leading-relaxed">
            <RichText spans={activeCard.body} onTermTap={openTermPopover} />
          </p>
        </div>

        {/* Mandatory Retrieval Micro-Check (Zero Passive Slides — LAW 05) */}
        <div className="surface-card p-[var(--card-pad,0.75rem)] space-y-1.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--brand-rose)]">
            <BookOpen className="w-3.5 h-3.5" />
            <span>تأكيد سريع قبل ما نكمل:</span>
          </div>
          <p className="text-xs sm:text-sm font-bold text-[var(--ink-primary)]">
            <RichText spans={activeCard.microCheck.prompt} onTermTap={openTermPopover} />
          </p>

          {activeCard.microCheck.kind === 'slider' ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-bold tabular-nums">
                <span>{activeCard.microCheck.min}</span>
                <span className="text-[var(--brand-primary)] text-base">
                  {sliderVal} {activeCard.microCheck.unit ?? ''}
                </span>
                <span>{activeCard.microCheck.max}</span>
              </div>
              <input
                type="range"
                min={activeCard.microCheck.min ?? 0}
                max={activeCard.microCheck.max ?? 10}
                value={sliderVal}
                onChange={(e) => setSliderVal(Number(e.target.value))}
                className="w-full accent-[var(--brand-primary)]"
              />
              <button
                type="button"
                onClick={handleSliderSubmit}
                className="w-full min-h-[42px] rounded-xl bg-[var(--brand-primary-soft)] text-[var(--brand-primary)] font-bold text-xs"
              >
                تحقق من القيمة
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {(activeCard.microCheck.choices ?? []).map((ch) => {
                const isSel = selectedChoice === ch.id;
                const isOk = isSel && checkPassed;
                const isRetry = isSel && !checkPassed;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onPointerDown={() => playTapSfx()}
                    onClick={() => handleChoiceTap(ch.id)}
                    className={`min-h-[46px] px-3 py-2 rounded-xl border text-xs sm:text-sm font-bold text-center tap-tactile ${
                      isOk
                        ? 'bg-[var(--state-mastery-soft)] border-[var(--state-mastery)] text-[var(--ink-primary)]'
                        : isRetry
                          ? 'bg-[var(--state-retry-soft)] border-[var(--state-retry)] text-[var(--ink-primary)]'
                          : 'bg-[var(--bg-subtle)] border-[var(--border-hairline)] text-[var(--ink-primary)]'
                    }`}
                  >
                    <RichText spans={ch.label} onTermTap={openTermPopover} />
                  </button>
                );
              })}
            </div>
          )}

          {checkFeedback && (
            <div
              className={`rounded-xl px-3 py-2 text-xs font-semibold flex items-center gap-2 ${
                checkPassed
                  ? 'bg-[var(--state-mastery-soft)] text-[var(--ink-primary)]'
                  : 'bg-[var(--state-retry-soft)] text-[var(--ink-primary)]'
              }`}
            >
              {checkPassed && <CheckCircle2 className="w-4 h-4 text-[var(--state-mastery)] shrink-0" />}
              <span>{checkFeedback}</span>
            </div>
          )}
        </div>
      </div>

      {/* Deep Audio + Synchronized Rich Transcript Bottom Sheet (3-Step Offline Fallback) */}
      {showTranscript && (
        <div
          className="fixed inset-0 z-40 bg-black/45 flex items-end justify-center p-3"
          onClick={() => {
            audioArbitrator.stopAll();
            setShowTranscript(false);
          }}
        >
          <div
            className="surface-card w-full max-w-lg max-h-[82dvh] overflow-y-auto p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Volume2 className={`w-5 h-5 text-[var(--brand-primary)] ${isDeepPlaying ? 'animate-pulse' : ''}`} />
                <div>
                  <div className="text-sm font-bold text-[var(--ink-primary)]">شرح نورا المفصّل</div>
                  <div className="text-[11px] text-[var(--ink-secondary)]">
                    {isDeepPlaying
                      ? audioState.playbackMode === 'm4a'
                        ? 'جاري تشغيل شرح نورا باللهجة المصرية...'
                        : 'النص التفاعلي الكامل (جاهز أوفلاين بدون إنترنت)'
                      : 'اضغطي تشغيل لسماع الشرح مرة تانية'}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handlePlayDeepAudio}
                  className="min-h-[40px] px-3 rounded-xl bg-[var(--brand-primary)] text-white text-xs font-bold flex items-center gap-1.5 tap-tactile"
                >
                  <Volume2 className="w-4 h-4" />
                  {isDeepPlaying ? 'إيقاف' : 'تشغيل'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    audioArbitrator.stopAll();
                    setShowTranscript(false);
                  }}
                  aria-label="إغلاق الشرح"
                  className="min-w-[40px] min-h-[40px] rounded-xl bg-[var(--bg-subtle)] flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="h-1.5 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden">
              <div
                className="h-full bg-[var(--brand-primary)] transition-all duration-150"
                style={{ width: `${Math.round(audioState.progress * 100)}%` }}
              />
            </div>

            <div className="rounded-2xl bg-[var(--bg-subtle)]/70 p-3 text-sm leading-relaxed text-[var(--ink-primary)]">
              <FileText className="w-4 h-4 text-[var(--brand-primary)] inline-block me-1.5" />
              <RichText spans={activeCard.deepAudio.transcript} onTermTap={openTermPopover} />
            </div>
          </div>
        </div>
      )}
    </Shell>
  );
};
