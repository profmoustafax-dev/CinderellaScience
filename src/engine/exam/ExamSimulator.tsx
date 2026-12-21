import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Award, CheckCircle2, Clock, ShieldCheck, Wrench } from 'lucide-react';
import { Shell } from '../ui/Shell';
import { useEngineStore } from '../store/useEngineStore';
import { RichText } from '../bidi/RichText';
import { ExamWidget, type WidgetSubmission } from './ExamWidgets';
import { audioArbitrator } from '../audio/AudioArbitrator';
import { sfxEngine, playTapSfx } from '../audio/sfx';
import { safeCommitGate } from '../adaptive/SafeCommitGate';
import type { PracticeItem } from '../types';

/**
 * Hermetically Isolated Official Language School Exam Simulator (#/exam/:subjectId/:paperId)
 * - Active Exam Paper is 100% pure authentic Official Language School English (dir="ltr", zero Arabic question text)
 * - ExamSessionGuard locks out hints, Voice Coach, AI Coach, and right/wrong SFX during active exam
 */

interface ExamSimulatorProps {
  examId: string;
}

interface FlatExamEntry {
  sectionTitleEn: string;
  sectionTitleAr: string;
  marks: number;
  item: PracticeItem;
}

export const ExamSimulator: React.FC<ExamSimulatorProps> = ({ examId }) => {
  const {
    exams,
    packBasePath,
    snapshot,
    submitExamResult,
    queueExamRemediation,
    triggerAiCoach,
    navigate,
    openTermPopover,
  } = useEngineStore();
  const blueprint = exams[examId];

  const flatEntries = useMemo<FlatExamEntry[]>(() => {
    if (!blueprint) return [];
    return blueprint.sections.flatMap((sec) =>
      sec.items.map((item) => ({
        sectionTitleEn: sec.titleEn,
        sectionTitleAr: sec.titleAr,
        marks: sec.marksPerItem,
        item,
      }))
    );
  }, [blueprint]);

  const [phase, setPhase] = useState<'reappraisal' | 'active' | 'debrief'>('reappraisal');
  const [useTimer, setUseTimer] = useState(snapshot.examHistory.length >= 3);
  const [secondsLeft, setSecondsLeft] = useState((blueprint?.suggestedMinutes ?? 30) * 60);
  const [pausedDuringExam, setPausedDuringExam] = useState(false);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, WidgetSubmission>>({});
  const [currentReady, setCurrentReady] = useState(false);
  const getterRef = useRef<(() => WidgetSubmission) | null>(null);

  useEffect(() => {
    safeCommitGate.setExamMode(true);
    audioArbitrator.setExamMode(true);
    sfxEngine.setExamMode(true);
    return () => {
      safeCommitGate.setExamMode(false);
      audioArbitrator.setExamMode(false);
      sfxEngine.setExamMode(false);
    };
  }, []);

  useEffect(() => {
    if (phase !== 'active' || !useTimer) return;
    const onVis = () => {
      if (document.visibilityState === 'hidden') setPausedDuringExam(true);
    };
    document.addEventListener('visibilitychange', onVis);
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        setSecondsLeft((s) => Math.max(0, s - 1));
      }
    }, 1000);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.clearInterval(id);
    };
  }, [phase, useTimer]);

  const handleReadyChange = useCallback(
    (ready: boolean, getSubmission: () => WidgetSubmission) => {
      setCurrentReady(ready);
      getterRef.current = getSubmission;
    },
    []
  );

  if (!blueprint || flatEntries.length === 0) {
    return (
      <Shell
        title="Official Exam"
        showBack
        isExamMode
        centerContent
        stageKey="exam-missing"
        bottomZone={
          <button
            type="button"
            dir="ltr"
            onClick={() => navigate('#/')}
            className="w-full min-h-[50px] rounded-2xl bg-[var(--brand-primary)] text-white font-bold text-sm"
          >
            Back Home
          </button>
        }
      >
        <p className="text-center text-sm text-[var(--ink-secondary)]">ورقة الامتحان مش متاحة دلوقتي.</p>
      </Shell>
    );
  }

  const finishExam = (finalAnswers: Record<string, WidgetSubmission>) => {
    let earnedMarks = 0;
    const missedIds: string[] = [];
    const strongKcs = new Set<string>();
    const weakKcs = new Set<string>();

    for (const entry of flatEntries) {
      const sub = finalAnswers[entry.item.itemId];
      const credit = sub?.grade.partialCredit ?? 0;
      earnedMarks += credit * entry.marks;
      if (sub?.grade.correct) {
        strongKcs.add(entry.item.kcId);
      } else {
        missedIds.push(entry.item.itemId);
        weakKcs.add(entry.item.kcId);
      }
    }

    const score = Number(earnedMarks.toFixed(1));
    submitExamResult({
      examId: blueprint.examId,
      completedAt: Date.now(),
      score,
      totalMarks: blueprint.totalMarks,
      timedMode: useTimer,
      pausedDuringExam,
      missedItemIds: missedIds,
      strongKcs: Array.from(strongKcs),
      weakKcs: Array.from(weakKcs),
    });
    void triggerAiCoach('exam_complete', { silent: true, force: true, mode: 'deep_diagnosis' });
    setPhase('debrief');
  };

  const lockAndNext = () => {
    playTapSfx();
    const curEntry = flatEntries[currentIdx];
    const sub: WidgetSubmission =
      currentReady && getterRef.current
        ? getterRef.current()
        : {
            grade: {
              correct: false,
              partialCredit: 0,
              errorCode: 'INCOMPLETE',
              feedbackAr: '',
            },
            rawSummary: '',
          };
    const nextAnswers = { ...answers, [curEntry.item.itemId]: sub };
    setAnswers(nextAnswers);

    if (currentIdx + 1 < flatEntries.length) {
      setCurrentIdx((i) => i + 1);
      setCurrentReady(false);
    } else {
      finishExam(nextAnswers);
    }
  };

  // PHASE 1: Pre-Exam Calm Reappraisal Card
  if (phase === 'reappraisal') {
    return (
      <Shell
        title="Official Exam"
        subtitle={blueprint.titleEn}
        showBack
        isExamMode
        centerContent
        stageKey={`exam-intro-${examId}`}
        bottomZone={
          <button
            type="button"
            dir="ltr"
            onClick={() => {
              playTapSfx();
              setPhase('active');
            }}
            data-guide="دوسي هنا عشان تبدئي ورقة الامتحان الرسمية بالإنجليزي من غير مقاطعة"
            className="w-full min-h-[52px] rounded-2xl bg-[var(--brand-primary)] text-white font-bold text-base tap-tactile"
          >
            Start Official Exam
          </button>
        }
      >
        <div className="surface-card p-5 space-y-4 text-center">
          <div className="w-14 h-14 rounded-2xl bg-[var(--brand-primary-soft)] text-[var(--brand-primary)] mx-auto flex items-center justify-center">
            <ShieldCheck className="w-7 h-7" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-xl font-extrabold text-[var(--ink-primary)] text-balance">
              التوتر طاقة، مش عدو
            </h2>
            <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
              خدي نفس هادي يا سندريلا — ورقة الامتحان دي بالإنجليزي بالكامل زي امتحان المدرسة الرسمية للغات بالظبط، بدون تلميحات عشان تقيسي مستواكي الحقيقي بثقة.
            </p>
          </div>

          <div dir="ltr" className="flex items-center justify-center gap-3 text-xs font-semibold text-[var(--ink-secondary)] tabular-nums border-y border-[var(--border-hairline)] py-2.5">
            <span>{flatEntries.length} Questions</span>
            <span aria-hidden="true">·</span>
            <span>{blueprint.totalMarks} Marks</span>
            <span aria-hidden="true">·</span>
            <span>100% English Paper</span>
          </div>

          <label dir="ltr" className="flex items-center justify-between gap-3 rounded-2xl bg-[var(--bg-subtle)] px-4 py-3 text-start cursor-pointer">
            <div>
              <div className="text-sm font-bold text-[var(--ink-primary)]">
                Optional Timer ({blueprint.suggestedMinutes} min)
              </div>
              <div className="text-xs text-[var(--ink-secondary)]">
                {snapshot.examHistory.length < 3
                  ? 'Off by default on your first exams for calm focus'
                  : 'Turn on to simulate timed exam conditions'}
              </div>
            </div>
            <input
              type="checkbox"
              checked={useTimer}
              onChange={(e) => setUseTimer(e.target.checked)}
              className="w-5 h-5 accent-[var(--brand-primary)]"
            />
          </label>
        </div>
      </Shell>
    );
  }

  // PHASE 3: Post-Exam Debrief Handoff
  if (phase === 'debrief') {
    const last = snapshot.examHistory[snapshot.examHistory.length - 1];
    const score = last?.score ?? 0;
    const total = blueprint.totalMarks;
    const pct = Math.round((score / Math.max(1, total)) * 100);
    const missedIds = last?.missedItemIds ?? [];
    const passedCount = flatEntries.length - missedIds.length;

    return (
      <Shell
        title="Exam Result"
        subtitle={blueprint.titleEn}
        showBack
        centerContent
        stageKey={`exam-debrief-${examId}`}
        bottomZone={
          <div className="flex items-center gap-2" dir="ltr">
            {missedIds.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  playTapSfx();
                  queueExamRemediation(missedIds);
                  navigate('#/practice/exam-remediation');
                }}
                data-guide="هياخد الأسئلة اللي محتاجة مراجعة على طول لحلقة التدريب الذكية"
                className="flex-1 min-h-[52px] rounded-2xl bg-[var(--brand-primary)] text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 tap-tactile"
              >
                <Wrench className="w-4 h-4 shrink-0" />
                Fix Exam Mistakes ({missedIds.length})
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                playTapSfx();
                navigate('#/');
              }}
              className={`${missedIds.length > 0 ? 'px-5' : 'flex-1'} min-h-[52px] rounded-2xl bg-[var(--bg-subtle)] text-[var(--ink-primary)] font-bold text-sm tap-tactile`}
            >
              Home
            </button>
          </div>
        }
      >
        <div className="surface-card p-4 space-y-3.5">
          <div className="rounded-2xl bg-[var(--state-mastery-soft)] p-3 flex items-start gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-[var(--state-mastery)] shrink-0 mt-0.5" />
            <div className="text-xs sm:text-sm">
              <div className="font-bold text-[var(--ink-primary)]">١) اللي مشي معاكي حلو جداً:</div>
              <p className="text-[var(--ink-secondary)]">
                حليتِ {passedCount} من {flatEntries.length} أسئلة بشكل صحيح ومستقل بدون أي مساعدة!
              </p>
            </div>
          </div>

          <div className="rounded-2xl bg-[var(--state-retry-soft)] p-3 flex items-start gap-2.5">
            <Award className="w-5 h-5 text-[var(--state-retry)] shrink-0 mt-0.5" />
            <div className="text-xs sm:text-sm">
              <div className="font-bold text-[var(--ink-primary)]">٢) النقاط اللي هنثبتها سوا:</div>
              <p className="text-[var(--ink-secondary)]">
                {missedIds.length === 0
                  ? 'ما شاء الله! قفّلتِ كل أفكار الورقة بامتياز.'
                  : `في ${missedIds.length} نقاط لسه مش ثابتة — بضغطة واحدة تحت هندخلها في حلقة العلاج الذكية.`}
              </p>
            </div>
          </div>

          <div className="text-center py-2 border-t border-[var(--border-hairline)]" dir="ltr">
            <div className="text-xs font-bold text-[var(--ink-secondary)]">Official Score</div>
            <div className="text-3xl font-extrabold text-[var(--brand-primary)] tabular-nums mt-0.5">
              {score} / {total} <span className="text-base font-bold text-[var(--ink-secondary)]">({pct}%)</span>
            </div>
            <div className="text-[11px] text-[var(--ink-secondary)] mt-1">
              Source: {blueprint.source}
            </div>
          </div>
        </div>
      </Shell>
    );
  }

  // PHASE 2: Active Hermetically Isolated Official English Exam Paper (100% LTR English!)
  const entry = flatEntries[currentIdx];
  const mins = Math.floor(secondsLeft / 60);
  const secs = String(secondsLeft % 60).padStart(2, '0');
  const finalFive = useTimer && secondsLeft <= 300;

  return (
    <Shell
      title="Official Exam"
      subtitle={`Question ${currentIdx + 1} of ${flatEntries.length} · ${blueprint.titleEn}`}
      showBack
      onBack={() => navigate('#/')}
      isExamMode
      stageKey={`exam-q-${entry.item.itemId}`}
      bottomZone={
        <div className="flex items-center gap-2" dir="ltr">
          <button
            type="button"
            disabled={currentIdx === 0}
            onClick={() => {
              playTapSfx();
              setCurrentIdx((i) => Math.max(0, i - 1));
            }}
            className="min-h-[50px] px-4 rounded-2xl bg-[var(--bg-subtle)] text-[var(--ink-primary)] font-bold text-sm disabled:opacity-40 tap-tactile"
          >
            Previous
          </button>
          <button
            type="button"
            onClick={lockAndNext}
            data-guide="ثبّتي إجابتك وروحي للسؤال اللي بعده في الورقة"
            className={`flex-1 min-h-[50px] rounded-2xl font-bold text-sm tap-tactile ${
              currentReady
                ? 'bg-[var(--brand-primary)] text-white'
                : 'bg-[var(--bg-subtle)] text-[var(--ink-secondary)]'
            }`}
          >
            {currentIdx + 1 === flatEntries.length ? 'Submit Exam' : 'Next Question'}
          </button>
        </div>
      }
    >
      <div dir="ltr" lang="en" className="space-y-3 w-full text-left">
        <div className="flex items-center justify-between gap-2 text-xs text-[var(--ink-secondary)]">
          <span className="font-extrabold text-[var(--brand-primary)]">{entry.sectionTitleEn}</span>
          <div className="flex items-center gap-2 tabular-nums shrink-0">
            <span className="font-bold">{entry.marks} {entry.marks === 1 ? 'pt' : 'pts'}</span>
            {useTimer && (
              <span
                className={`inline-flex items-center gap-1 font-bold ${
                  finalFive ? 'text-[var(--state-retry)]' : 'text-[var(--ink-secondary)]'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                {mins}:{secs}
              </span>
            )}
          </div>
        </div>

        <div className="surface-card p-3.5">
          <p className="text-sm sm:text-base font-bold text-[var(--ink-primary)] leading-relaxed">
            <RichText spans={entry.item.prompt} onTermTap={openTermPopover} />
          </p>
        </div>

        <ExamWidget
          item={entry.item}
          rigor="EXAM_LEVEL"
          packBasePath={packBasePath}
          onTermTap={openTermPopover}
          onReadyChange={handleReadyChange}
        />
      </div>
    </Shell>
  );
};
