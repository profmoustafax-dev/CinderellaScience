import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Award, CheckCircle2, HeartHandshake, HelpCircle, Lightbulb, RotateCcw, Sparkles } from 'lucide-react';
import { Shell } from './Shell';
import { useEngineStore } from '../store/useEngineStore';
import { RichText } from '../bidi/RichText';
import { ExamWidget, type WidgetSubmission } from '../exam/ExamWidgets';
import { VisualAnchor } from '../visuals/VisualAnchor';
import { generateScienceProblem } from '../math/scienceGenerators';
import { workerClient } from '../workers/workerClient';
import { audioArbitrator } from '../audio/AudioArbitrator';
import { sfxEngine, playTapSfx } from '../audio/sfx';
import type { AtomicCard, ErrorCode, LoopStage, PracticeItem } from '../types';

/**
 * LAW 08, 09, 10, 11 — Complete 8-Stage Error-Based Learning Loop FSM
 * 1. QUESTION -> 2. THINKING (optional "متأكدة؟" + honorable "مش عارفة")
 * -> 3. ERROR_DIAGNOSIS -> 4. COGNITIVE_INTERVENTION (NEVER reveals final answer!)
 * -> 5. SELF_CORRECTION (earned on original item, max 2 tries)
 * -> 6. INDEPENDENT_PRACTICE (fresh isomorphic variants)
 * -> 7. KNOWLEDGE_TRANSFER -> 8. DELAYED_MASTERY + Compassion Break + Peak-End Win
 */

interface PracticeLoopViewProps {
  lessonFilter?: string; // lessonId | 'sprint' | 'exam-remediation'
}

const ERROR_LABEL_AR: Record<ErrorCode, string> = {
  CONCEPT: 'تثبيت الفكرة العلمية',
  PREREQ: 'نراجع الأساس الأول',
  PROC: 'ترتيب الخطوات والوحدة',
  CALC: 'مراجعة الحساب الرقمي',
  TERM: 'تثبيت المصطلح الإنجليزي',
  LANG_READ: 'قراءة رأس السؤال بدقة',
  REPRESENTATION: 'قراءة الرسم العلمي',
  INCOMPLETE: 'تكملة باقي الفكرة',
  IMPULSIVE_SLIP: 'ناخد ثانية زيادة للتفكير',
  AMBIGUOUS: 'توضيح بسيط',
};

export const PracticeLoopView: React.FC<PracticeLoopViewProps> = ({ lessonFilter }) => {
  const {
    units,
    exams,
    packBasePath,
    snapshot,
    recordAttempt,
    clearExamRemediationItem,
    finishSprint,
    navigate,
    openTermPopover,
    showToast,
  } = useEngineStore();

  const allItems = useMemo<PracticeItem[]>(() => {
    const unitItems = Object.values(units).flatMap((u) =>
      u.lessons.flatMap((l) => l.practiceItems)
    );
    const examItems = Object.values(exams).flatMap((ex) =>
      ex.sections.flatMap((s) => s.items)
    );
    // Include fresh code-computed parametric items (LAW 07)
    const generated: PracticeItem[] = [
      generateScienceProblem('gen.neutrons_from_AZ', Date.now()),
      generateScienceProblem('gen.shell_2n2', Date.now() + 1),
      generateScienceProblem('gen.periodic_location', Date.now() + 2),
      generateScienceProblem('gen.density_calc', Date.now() + 3),
    ];
    const map = new Map<string, PracticeItem>();
    for (const it of [...unitItems, ...examItems, ...generated]) {
      map.set(it.itemId, it);
    }
    return Array.from(map.values());
  }, [units, exams]);

  const allCardsMap = useMemo<Record<string, AtomicCard>>(() => {
    const map: Record<string, AtomicCard> = {};
    for (const u of Object.values(units)) {
      for (const l of u.lessons) {
        for (const c of l.cards) map[c.cardId] = c;
        for (const [k, ac] of Object.entries(l.altCards)) map[k] = ac;
      }
    }
    return map;
  }, [units]);

  const [queue, setQueue] = useState<PracticeItem[]>([]);
  const [idx, setIdx] = useState(0);
  const [stage, setStage] = useState<LoopStage>('THINKING');
  const [highConfidence, setHighConfidence] = useState(false);
  const [currentReady, setCurrentReady] = useState(false);
  const [diagnosisCode, setDiagnosisCode] = useState<ErrorCode | null>(null);
  const [feedbackAr, setFeedbackAr] = useState<string | null>(null);
  const [selfCorrectionTries, setSelfCorrectionTries] = useState(0);
  const [consecutiveMisses, setConsecutiveMisses] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [cardStartedPerf, setCardStartedPerf] = useState(() => performance.now());
  const getterRef = useRef<(() => WidgetSubmission) | null>(null);

  useEffect(() => {
    audioArbitrator.resetSprintCounter();
    void (async () => {
      const targetLesson =
        lessonFilter && lessonFilter !== 'sprint' && lessonFilter !== 'exam-remediation'
          ? lessonFilter
          : undefined;
      const remIds = lessonFilter === 'exam-remediation' ? snapshot.examRemediationQueue : [];
      const composed = await workerClient.composeSprint({
        allItems,
        kcStates: snapshot.kcStates,
        examRemediationQueue: remIds,
        targetLessonId: targetLesson,
      });
      setQueue(composed);
      setIdx(0);
      setStage('THINKING');
      setCardStartedPerf(performance.now());
    })();
  }, [lessonFilter, allItems]);

  const currentItem = queue[idx];

  const handleReadyChange = useCallback(
    (ready: boolean, getSubmission: () => WidgetSubmission) => {
      setCurrentReady(ready);
      getterRef.current = getSubmission;
    },
    []
  );

  const advanceToNextItem = () => {
    setDiagnosisCode(null);
    setFeedbackAr(null);
    setHighConfidence(false);
    setSelfCorrectionTries(0);
    setCurrentReady(false);
    setCardStartedPerf(performance.now());
    if (idx + 1 < queue.length) {
      setIdx((i) => i + 1);
      setStage('THINKING');
    } else {
      sfxEngine.playMastery();
      finishSprint();
      setStage('SPRINT_COMPLETE');
      void audioArbitrator.coachSay('sprint_complete', { force: true, eventKind: 'sprint' });
    }
  };

  const handleSubmit = async (idk = false) => {
    if (!currentItem) return;
    playTapSfx();
    const latencyMs = Math.max(200, Math.round(performance.now() - cardStartedPerf));
    const sub = idk
      ? {
          grade: {
            correct: false,
            partialCredit: 0,
            errorCode: 'CONCEPT' as ErrorCode,
            feedbackAr: 'شجاعة جداً إنك قلتِ مش عارفة! دي أفضل طريقة نتعلم بيها بسرعة.',
          },
          rawSummary: 'IDK',
        }
      : getterRef.current?.();

    if (!sub) return;
    const isAssisted = stage === 'SELF_CORRECTION';

    const { diagnosis } = await recordAttempt({
      item: currentItem,
      correct: sub.grade.correct,
      assisted: isAssisted,
      idk,
      highConfidence,
      latencyMs,
      explicitErrorCode: sub.grade.errorCode,
      consecutiveMisses,
    });

    if (sub.grade.correct) {
      sfxEngine.playCorrect();
      setConsecutiveMisses(0);
      setCorrectCount((c) => c + 1);
      setFeedbackAr(sub.grade.feedbackAr);
      clearExamRemediationItem(currentItem.itemId);

      // If she earned Self-Correction (Stage 5), inject a fresh isomorphic parametric variant (Stage 6)
      if (stage === 'SELF_CORRECTION' && currentItem.generatorId) {
        const freshVariant = generateScienceProblem(currentItem.generatorId, Date.now() + 77);
        setQueue((q) => [...q.slice(0, idx + 1), freshVariant, ...q.slice(idx + 1)]);
        showToast('ممتازة! أتقنتِ التصحيح — جربي مثال جديد بنفس الفكرة تثبتيها.');
      }
      setStage('INDEPENDENT_PRACTICE');
      return;
    }

    // Wrong or IDK -> Stage 3 Diagnosis & Fatigue Check
    sfxEngine.playRetry();
    const nextMisses = consecutiveMisses + 1;
    setConsecutiveMisses(nextMisses);
    const errCode = diagnosis?.errorCode ?? sub.grade.errorCode ?? 'CONCEPT';
    setDiagnosisCode(errCode);
    setFeedbackAr(sub.grade.feedbackAr);

    if (nextMisses >= 3) {
      setStage('COMPASSION_BREAK');
      void audioArbitrator.coachSay('compassion_break', { force: true, eventKind: 'sprint' });
      return;
    }

    if (stage === 'SELF_CORRECTION') {
      const tries = selfCorrectionTries + 1;
      setSelfCorrectionTries(tries);
      if (tries >= 2) {
        // Max 2 self-correction tries -> show worked example cleanly + move on with dignity
        setStage('INDEPENDENT_PRACTICE');
        return;
      }
    }

    // Enter Stage 4: COGNITIVE_INTERVENTION (NEVER reveals the final answer!)
    setStage('COGNITIVE_INTERVENTION');
    void audioArbitrator.coachSay(
      errCode === 'IMPULSIVE_SLIP' ? 'slow_down' : errCode === 'TERM' ? 'term_focus' : 'gentle_retry',
      { eventKind: 'error', errorClass: errCode }
    );
  };

  if (stage === 'COMPASSION_BREAK') {
    return (
      <Shell
        title="استراحة قصيرة"
        showBack
        centerContent
        stageKey="compassion-break"
        bottomZone={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setConsecutiveMisses(0);
                advanceToNextItem();
              }}
              className="flex-1 min-h-[52px] rounded-2xl bg-[var(--brand-primary)] text-white font-bold text-sm"
            >
              سؤال خفيف نختم بيه
            </button>
            <button
              type="button"
              onClick={() => navigate('#/')}
              className="px-5 min-h-[52px] rounded-2xl bg-[var(--bg-subtle)] text-[var(--ink-primary)] font-bold text-sm"
            >
              كفاية النهاردة
            </button>
          </div>
        }
      >
        <div className="surface-card p-5 text-center space-y-3">
          <HeartHandshake className="w-10 h-10 text-[var(--brand-rose)] mx-auto" />
          <h2 className="text-lg font-extrabold text-[var(--ink-primary)]">
            خدي نفس يا سندريلا… كفاية كده النهاردة
          </h2>
          <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
            مخك بذل مجهود حلو، ولما بنرتاح شوية المعلومات بتثبت أحسن. تحبي نختم بسؤال سهل تكسبي بيه ثقة ولا نكمل بكرة؟
          </p>
        </div>
      </Shell>
    );
  }

  if (stage === 'SPRINT_COMPLETE') {
    return (
      <Shell
        title="جولة مذاكرة مكتملة"
        showBack
        centerContent
        stageKey="sprint-done"
        bottomZone={
          <button
            type="button"
            onPointerDown={() => playTapSfx()}
            onClick={() => navigate('#/')}
            className="w-full min-h-[54px] rounded-2xl bg-[var(--brand-primary)] text-white font-bold text-base tap-tactile"
          >
            ارجعي للرئيسية
          </button>
        }
      >
        <div className="surface-card p-5 text-center space-y-3.5">
          <Sparkles className="w-11 h-11 text-[var(--state-mastery)] mx-auto" />
          <h2 className="text-xl font-extrabold text-[var(--ink-primary)]">
            عاش يا سندريلا! خلّصتِ جولتك بنجاح
          </h2>
          <p className="text-sm text-[var(--ink-secondary)]">
            جاوبتي على {correctCount} من {queue.length} أسئلة بإتقان. كل مرة بتقربي أكتر للامتياز.
          </p>
          <div className="rounded-2xl bg-[var(--bg-subtle)] p-3 text-xs text-[var(--ink-primary)] font-semibold">
            خطة بكرة: مراجعة سريعة لمدة 3 دقايق على المصطلحات الإنجليزية + تكملة الدرس اللي عليه الدور.
          </div>
        </div>
      </Shell>
    );
  }

  if (!currentItem) {
    return (
      <Shell
        title="التدريب الذكي"
        showBack
        centerContent
        stageKey="practice-loading"
        bottomZone={
          <button
            type="button"
            onClick={() => navigate('#/')}
            className="w-full min-h-[52px] rounded-2xl bg-[var(--bg-subtle)] text-[var(--ink-primary)] font-bold"
          >
            ارجعي للرئيسية
          </button>
        }
      >
        <p className="text-center text-sm text-[var(--ink-secondary)]">بنجهّزلك جولتك الذكية دلوقتي...</p>
      </Shell>
    );
  }

  // STAGE 4: COGNITIVE INTERVENTION (Error-Specific Atomic Card — NEVER reveals final answer!)
  if (stage === 'COGNITIVE_INTERVENTION') {
    const interventionCard = currentItem.interventionCardIds
      .map((id) => allCardsMap[id])
      .find(Boolean);

    return (
      <Shell
        title="توضيح سريع قبل المحاولة التانية"
        subtitle={diagnosisCode ? ERROR_LABEL_AR[diagnosisCode] : 'مراجعة سريعة'}
        showBack
        stageKey={`intervene-${currentItem.itemId}`}
        bottomZone={
          <button
            type="button"
            onPointerDown={() => playTapSfx()}
            onClick={() => {
              setStage('SELF_CORRECTION');
              setCardStartedPerf(performance.now());
            }}
            data-guide="ارجعي لنفس السؤال وجربي تصححيه بنفسك بعد ما افتكرتِ القاعدة"
            className="w-full min-h-[54px] rounded-2xl bg-[var(--brand-primary)] text-white font-bold text-sm flex items-center justify-center gap-2 tap-tactile"
          >
            <RotateCcw className="w-4 h-4" />
            فهمت! رجّعيني أصحح إجابتي بنفسي
          </button>
        }
      >
        <div className="surface-card p-4 space-y-3">
          <div className="rounded-xl bg-[var(--state-retry-soft)] px-3 py-2 text-xs font-bold text-[var(--ink-primary)] flex items-center gap-2">
            <Lightbulb className="w-4 h-4 text-[var(--state-retry)] shrink-0" />
            <span>{feedbackAr ?? 'النقطة دي لسه مش ثابتة — تعالي نراجع المفتاح بتاعها في ثواني.'}</span>
          </div>

          {interventionCard ? (
            <>
              <h3 className="text-base font-extrabold text-[var(--ink-primary)]">
                <RichText spans={interventionCard.title} onTermTap={openTermPopover} />
              </h3>
              <VisualAnchor
                primitive={interventionCard.visual.primitive}
                params={interventionCard.visual.params}
                svgAsset={interventionCard.visual.svgAsset}
                imageAsset={interventionCard.visual.imageAsset}
                packBasePath={packBasePath}
                zoomable={interventionCard.visual.zoomable}
                altAr={interventionCard.visual.altAr}
              />
              <p className="text-sm text-[var(--ink-primary)] leading-relaxed">
                <RichText spans={interventionCard.body} onTermTap={openTermPopover} />
              </p>
            </>
          ) : (
            <p className="text-sm text-[var(--ink-primary)] leading-relaxed">
              {currentItem.spotlightHintAr}
            </p>
          )}
        </div>
      </Shell>
    );
  }

  // STAGE 2 (THINKING), STAGE 5 (SELF_CORRECTION), STAGE 6 (POST-SUBMIT FEEDBACK)
  const isPostSubmit = stage === 'INDEPENDENT_PRACTICE';
  const showConfidenceChip = idx % 3 === 0 && !isPostSubmit;

  return (
    <Shell
      title={stage === 'SELF_CORRECTION' ? 'فرصتك للتصحيح الذاتي' : 'جولة التدريب الذكي'}
      subtitle={`سؤال ${idx + 1} من ${queue.length} · تدريب`}
      showBack
      stageKey={`practice-${currentItem.itemId}-${stage}`}
      bottomZone={
        isPostSubmit ? (
          <button
            type="button"
            onPointerDown={() => playTapSfx()}
            onClick={advanceToNextItem}
            className="w-full min-h-[54px] rounded-2xl bg-[var(--brand-primary)] text-white font-bold text-sm tap-tactile"
          >
            {idx + 1 === queue.length ? 'خلّصي الجولة' : 'السؤال اللي بعده'}
          </button>
        ) : (
          <div className="flex items-center gap-2">
            {/* LAW 11: Honorable "مش عارفة" option (zero penalty!) */}
            <button
              type="button"
              onPointerDown={() => playTapSfx()}
              onClick={() => void handleSubmit(true)}
              data-guide="اختيار شجاع لما تكوني مش متأكدة — بيشرحلك القاعدة فوراً بدون أي خسارة"
              className="min-h-[52px] px-3.5 rounded-2xl bg-[var(--bg-subtle)] text-[var(--ink-secondary)] font-bold text-xs flex items-center gap-1 tap-tactile shrink-0"
            >
              <HelpCircle className="w-4 h-4" />
              مش عارفة
            </button>
            <button
              type="button"
              disabled={!currentReady}
              onPointerDown={() => playTapSfx()}
              onClick={() => void handleSubmit(false)}
              data-guide="تأكيد إجابتك ومعرفة التقييم فوراً"
              className={`flex-1 min-h-[52px] rounded-2xl font-bold text-sm tap-tactile ${
                currentReady
                  ? 'bg-[var(--brand-primary)] text-white'
                  : 'bg-[var(--bg-subtle)] text-[var(--ink-secondary)] opacity-60'
              }`}
            >
              تأكيد الإجابة
            </button>
          </div>
        )
      }
    >
      <div className="w-full space-y-2.5">
        {stage === 'SELF_CORRECTION' && (
          <div className="rounded-xl bg-[var(--brand-primary-soft)] px-3 py-2 text-xs font-bold text-[var(--brand-primary)]">
            مفتاح التفكير: {currentItem.spotlightHintAr}
          </div>
        )}

        <div className="surface-card p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-[var(--ink-secondary)]">
              صفحة {currentItem.sourcePage} · {currentItem.isTransfer ? 'تطبيق جديد' : 'تدريب'}
            </span>
            {showConfidenceChip && (
              <button
                type="button"
                onPointerDown={() => playTapSfx()}
                onClick={() => setHighConfidence((v) => !v)}
                className={`px-2.5 py-1 rounded-xl text-[11px] font-bold border ${
                  highConfidence
                    ? 'bg-[var(--brand-rose-soft)] border-[var(--brand-rose)] text-[var(--brand-rose)]'
                    : 'bg-[var(--bg-subtle)] border-[var(--border-hairline)] text-[var(--ink-secondary)]'
                }`}
              >
                {highConfidence ? 'متأكدة ١٠٠٪ ✓' : 'متأكدة؟'}
              </button>
            )}
          </div>

          <p className="text-sm sm:text-base font-bold text-[var(--ink-primary)] leading-relaxed">
            <RichText spans={currentItem.prompt} onTermTap={openTermPopover} />
          </p>
        </div>

        <ExamWidget
          item={currentItem}
          rigor="SUPPORT_LEVEL"
          disabled={isPostSubmit}
          onTermTap={openTermPopover}
          onReadyChange={handleReadyChange}
        />

        {isPostSubmit && (
          <div className="rounded-2xl bg-[var(--state-mastery-soft)] border border-[var(--state-mastery)]/40 p-3 space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-extrabold text-[var(--state-mastery)]">
              {selfCorrectionTries >= 2 ? (
                <Award className="w-4 h-4" />
              ) : (
                <CheckCircle2 className="w-4 h-4" />
              )}
              <span>{feedbackAr ?? 'إجابة ممتازة!'}</span>
            </div>
            <p className="text-xs text-[var(--ink-primary)] leading-relaxed">
              {currentItem.explanationAr}
            </p>
          </div>
        )}
      </div>
    </Shell>
  );
};
