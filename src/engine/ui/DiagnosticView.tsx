import React, { useMemo, useState } from 'react';
import { Compass, CheckCircle2, HelpCircle } from 'lucide-react';
import { Shell } from './Shell';
import { useEngineStore } from '../store/useEngineStore';
import { RichText } from '../bidi/RichText';
import { createInitialKcState, updateKcMastery } from '../adaptive/core';
import { sfxEngine, playTapSfx } from '../audio/sfx';
import type { KcState, PracticeItem } from '../types';

/**
 * 6-Minute Foundation Map Diagnostic ("خريطتك الذكية")
 * Probes Grade 5/6 foundations & Unit 1 prerequisites calmly with adaptive DAG descent.
 * Framed empowering — never a punitive remedial placement test.
 */

export const DiagnosticView: React.FC = () => {
  const { units, kcGraph, completeDiagnostic, navigate, openTermPopover } = useEngineStore();

  const diagnosticItems = useMemo<PracticeItem[]>(() => {
    const all = Object.values(units).flatMap((u) =>
      u.lessons.flatMap((l) => l.practiceItems)
    );
    const tagged = all.filter((i) => i.isDiagnostic);
    return (tagged.length >= 6 ? tagged : all.filter((i) => i.format === 'mcq')).slice(0, 8);
  }, [units]);

  const [step, setStep] = useState<'intro' | 'active' | 'summary'>('intro');
  const [idx, setIdx] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, boolean>>({});
  const [kcUpdates, setKcUpdates] = useState<Record<string, KcState>>({});
  const [consecutivePasses, setConsecutivePasses] = useState(0);

  const current = diagnosticItems[idx];

  const handleAnswer = (idk: boolean) => {
    if (!current) return;
    playTapSfx();
    const chosen = current.choices?.find((c) => c.id === selectedId);
    const correct = !idk && Boolean(chosen?.isCorrect);

    const todayIso = new Date().toISOString().slice(0, 10);
    const baseState = kcUpdates[current.kcId] ?? createInitialKcState(current.kcId);
    const nextState = updateKcMastery(baseState, {
      correct,
      assisted: false,
      idk,
      itemDifficulty: current.difficulty,
      guessProb: 0.25,
      latencyMs: 6000,
      todayIso,
      nowMs: Date.now(),
    });

    const nextUpdates = { ...kcUpdates, [current.kcId]: nextState };
    const nextResults = { ...results, [current.kcId]: correct };
    setKcUpdates(nextUpdates);
    setResults(nextResults);
    setSelectedId(null);

    const nextPasses = correct ? consecutivePasses + 1 : 0;
    setConsecutivePasses(nextPasses);

    if (idx + 1 < diagnosticItems.length) {
      setIdx((i) => i + 1);
    } else {
      sfxEngine.playMastery();
      completeDiagnostic(nextUpdates);
      setStep('summary');
    }
  };

  if (step === 'intro') {
    return (
      <Shell
        title="خريطتك الذكية"
        subtitle="فحص هادي لمدة 6 دقايق"
        showBack
        centerContent
        stageKey="diag-intro"
        bottomZone={
          <button
            type="button"
            onPointerDown={() => {
              sfxEngine.unlock();
              playTapSfx();
            }}
            onClick={() => setStep('active')}
            data-guide="دوسي هنا عشان نرسم خريطتك الذكية ونعرف النقاط القوية والأساسيات"
            className="w-full min-h-[54px] rounded-2xl bg-[var(--brand-primary)] text-white font-bold text-base tap-tactile"
          >
            ابدئي رسم خريطتي
          </button>
        }
      >
        <div className="surface-card p-5 text-center space-y-3.5">
          <div className="w-14 h-14 rounded-2xl bg-[var(--brand-primary-soft)] text-[var(--brand-primary)] mx-auto flex items-center justify-center">
            <Compass className="w-7 h-7" />
          </div>
          <h2 className="text-xl font-extrabold text-[var(--ink-primary)] text-balance">
            تعالي نرسم خريطتك الذكية
          </h2>
          <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
            دي مش امتحان خالص! دي {diagnosticItems.length} أسئلة سريعة بتعرفنا إيه الأساسيات اللي ثابتة عندك من سنة خامسة وسادسة وإيه اللي نبدأ بيه مع بعض بهدوء. لو مش متأكدة دوسي «مش عارفة» بكل راحة.
          </p>
        </div>
      </Shell>
    );
  }

  if (step === 'summary') {
    const entries = Object.entries(results);
    const strong = entries.filter(([, ok]) => ok);
    const focus = entries.filter(([, ok]) => !ok);

    return (
      <Shell
        title="خريطتك جاهزة"
        showBack
        centerContent
        stageKey="diag-summary"
        bottomZone={
          <button
            type="button"
            onPointerDown={() => playTapSfx()}
            onClick={() => navigate('#/')}
            className="w-full min-h-[54px] rounded-2xl bg-[var(--brand-primary)] text-white font-bold text-base tap-tactile"
          >
            يلا نبدأ المذاكرة دلوقتي
          </button>
        }
      >
        <div className="surface-card p-4 space-y-3">
          <div className="flex items-center gap-2 text-[var(--state-mastery)] font-extrabold">
            <CheckCircle2 className="w-5 h-5" />
            <span>خريطتك الذكية اترسمت بنجاح!</span>
          </div>
          <p className="text-xs sm:text-sm text-[var(--ink-secondary)]">
            أنتِ جاهزة على {strong.length} مهارات أساسية، وهنثبّت {focus.length} نقاط بالراحة أثناء الدروس.
          </p>
          <div className="space-y-1.5">
            {entries.slice(0, 5).map(([kcId, ok]) => (
              <div
                key={kcId}
                className="flex items-center justify-between px-3 py-2 rounded-xl bg-[var(--bg-subtle)] text-xs"
              >
                <span className="font-bold text-[var(--ink-primary)] truncate">
                  {kcGraph[kcId]?.titleAr ?? kcId}
                </span>
                <span
                  className={`font-bold shrink-0 ${
                    ok ? 'text-[var(--state-mastery)]' : 'text-[var(--state-retry)]'
                  }`}
                >
                  {ok ? 'ثابتة ✓' : 'هنثبتها سوا'}
                </span>
              </div>
            ))}
          </div>
        </div>
      </Shell>
    );
  }

  if (!current) return null;

  return (
    <Shell
      title="خريطتك الذكية"
      subtitle={`سؤال ${idx + 1} من ${diagnosticItems.length}`}
      showBack
      stageKey={`diag-q-${current.itemId}`}
      bottomZone={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onPointerDown={() => playTapSfx()}
            onClick={() => handleAnswer(true)}
            data-guide="لو السؤال جديد عليكي دوسي مش عارفة بكل راحة"
            className="min-h-[52px] px-4 rounded-2xl bg-[var(--bg-subtle)] text-[var(--ink-secondary)] font-bold text-xs flex items-center gap-1"
          >
            <HelpCircle className="w-4 h-4" />
            مش عارفة
          </button>
          <button
            type="button"
            disabled={!selectedId}
            onPointerDown={() => playTapSfx()}
            onClick={() => handleAnswer(false)}
            className={`flex-1 min-h-[52px] rounded-2xl font-bold text-sm tap-tactile ${
              selectedId
                ? 'bg-[var(--brand-primary)] text-white'
                : 'bg-[var(--bg-subtle)] text-[var(--ink-secondary)] opacity-60'
            }`}
          >
            اللي بعده
          </button>
        </div>
      }
    >
      <div className="w-full space-y-3">
        <div className="h-1.5 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden">
          <div
            className="h-full bg-[var(--brand-primary)] transition-all"
            style={{ width: `${((idx + 1) / diagnosticItems.length) * 100}%` }}
          />
        </div>

        <div className="surface-card p-3.5">
          <p className="text-sm sm:text-base font-bold text-[var(--ink-primary)] leading-relaxed">
            <RichText spans={current.prompt} onTermTap={openTermPopover} />
          </p>
        </div>

        <div className="space-y-2">
          {(current.choices ?? []).map((ch, i) => (
            <button
              key={ch.id}
              type="button"
              onPointerDown={() => playTapSfx()}
              onClick={() => setSelectedId(ch.id)}
              className={`w-full min-h-[52px] px-3.5 py-2.5 rounded-2xl border text-start flex items-center gap-3 tap-tactile ${
                selectedId === ch.id
                  ? 'bg-[var(--brand-primary-soft)] border-[var(--brand-primary)] font-bold'
                  : 'bg-[var(--bg-surface)] border-[var(--border-hairline)]'
              }`}
            >
              <span className="w-7 h-7 rounded-xl bg-[var(--bg-subtle)] flex items-center justify-center text-xs font-bold shrink-0">
                {String.fromCharCode(65 + i)}
              </span>
              <span className="text-sm">
                <RichText spans={ch.label} onTermTap={openTermPopover} />
              </span>
            </button>
          ))}
        </div>
      </div>
    </Shell>
  );
};
