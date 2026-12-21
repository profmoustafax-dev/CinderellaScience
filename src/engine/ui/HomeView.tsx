import React, { useState } from 'react';
import {
  Award,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  Download,
  Flame,
  Lock,
  Play,
  Sparkles,
} from 'lucide-react';
import { Shell } from './Shell';
import { useEngineStore } from '../store/useEngineStore';
import { sfxEngine, playTapSfx } from '../audio/sfx';
import { audioArbitrator } from '../audio/AudioArbitrator';
import { usePWAInstall } from '../pwa/usePWAInstall';

/**
 * Main Zero-Scroll Mobile Learning Studio Home
 * Clean, calm, editorial Dusk Lantern aesthetic tailored for a 13yo learner.
 */

export const HomeView: React.FC = () => {
  const { manifest, units, snapshot, offlineUnits, navigate } = useEngineStore();
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const [selectedUnitIdx, setSelectedUnitIdx] = useState(0);

  if (!manifest) return null;

  const currentUnitMeta = manifest.units[selectedUnitIdx] ?? manifest.units[0];
  const currentUnitData = units[currentUnitMeta.unitId];
  const isUnitReady = currentUnitMeta.status === 'ready' && Boolean(currentUnitData);
  const isUnitOffline = Boolean(offlineUnits[currentUnitMeta.unitId]);
  const unitExam =
    manifest.exams.find(
      (e) => e.unitScope.length === 1 && e.unitScope.includes(currentUnitMeta.unitId)
    ) ?? manifest.exams[0];
  const comprehensiveExam = manifest.exams.find((e) => e.unitScope.length > 1);

  const handleStartStudy = () => {
    audioArbitrator.unlock();
    playTapSfx();
    if (!snapshot.diagnosticCompleted) {
      navigate('#/diagnostic');
      return;
    }
    navigate('#/practice/sprint');
    void audioArbitrator.coachSay('session_welcome', { force: true, eventKind: 'sprint' });
  };

  return (
    <Shell
      title={manifest.subjectNameAr}
      subtitle={`${manifest.subjectNameEn} · ${manifest.textbookAuthority.editionYear}`}
      stageKey={`home-${currentUnitMeta.unitId}`}
      bottomZone={
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onPointerDown={() => {
                sfxEngine.unlock();
                playTapSfx();
              }}
              onClick={handleStartStudy}
              data-guide="يبدأ جولتك الذكية اليومية لمدة 12 دقيقة أو خريطتك الذكية أول مرة"
              className="flex-1 min-h-[46px] px-3 rounded-2xl bg-[var(--brand-primary)] text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 tap-tactile min-w-0"
            >
              <Play className="w-4 h-4 fill-current shrink-0" />
              <span className="truncate">
                {snapshot.diagnosticCompleted ? 'ابدئي المذاكرة (12 دقيقة)' : 'ابدئي المذاكرة — خريطتك الذكية'}
              </span>
            </button>

            {unitExam && (
              <button
                type="button"
                onPointerDown={() => {
                  sfxEngine.unlock();
                  playTapSfx();
                }}
                onClick={() => navigate(`#/exam/${manifest.subjectId}/${unitExam.examId}`)}
                data-guide="يدخلك على امتحان الوحدة الرسمي بدرجات الوزارة الحقيقية"
                className="min-h-[46px] px-3 rounded-2xl bg-[var(--bg-subtle)] text-[var(--ink-primary)] font-bold text-xs flex items-center gap-1.5 border border-[var(--border-hairline)] tap-tactile shrink-0"
              >
                <ClipboardCheck className="w-4 h-4 text-[var(--brand-rose)] shrink-0" />
                امتحان U{currentUnitMeta.officialOrder}
              </button>
            )}
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onPointerDown={() => playTapSfx()}
              onClick={() => navigate('#/diagnostic')}
              className="min-h-[32px] rounded-xl text-[11px] font-bold text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] flex items-center justify-center gap-1"
            >
              <Compass className="w-3.5 h-3.5 shrink-0" /> خريطتك
            </button>
            <button
              type="button"
              onPointerDown={() => playTapSfx()}
              onClick={() => navigate('#/progress')}
              data-guide="يورّيكِ تقدمك وإعدادات الأوفلاين والنسخة الاحتياطية"
              className="min-h-[32px] rounded-xl text-[11px] font-bold text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] flex items-center justify-center gap-1"
            >
              <Award className="w-3.5 h-3.5 shrink-0" /> تقدمي
            </button>
            {comprehensiveExam ? (
              <button
                type="button"
                onPointerDown={() => {
                  sfxEngine.unlock();
                  playTapSfx();
                }}
                onClick={() => navigate(`#/exam/${manifest.subjectId}/${comprehensiveExam.examId}`)}
                data-guide="امتحان شامل لكل وحدات الترم الأول من نماذج الوزارة الرسمية"
                className="min-h-[34px] rounded-xl text-[11px] font-bold text-[var(--brand-rose)] bg-[var(--brand-rose)]/10 flex items-center justify-center gap-1 tap-tactile"
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" /> امتحان الترم
              </button>
            ) : !isInstalled && isInstallable ? (
              <button
                type="button"
                onClick={() => void install()}
                className="min-h-[34px] rounded-xl text-[11px] font-bold text-[var(--brand-primary)] bg-[var(--brand-primary-soft)] flex items-center justify-center gap-1"
              >
                <Download className="w-3.5 h-3.5 shrink-0" /> تثبيت التطبيق
              </button>
            ) : (
              <button
                type="button"
                onPointerDown={() => playTapSfx()}
                onClick={() => navigate('#/practice/sprint')}
                className="min-h-[34px] rounded-xl text-[11px] font-bold text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] flex items-center justify-center gap-1"
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" /> تدريب سريع
              </button>
            )}
          </div>
        </div>
      }
    >
      <div className="w-full space-y-2">
        {/* Greeting + Honest Offline Status */}
        <div className="flex items-center justify-between px-1">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-extrabold text-[var(--ink-primary)] leading-tight">
              أهلاً يا سندريلا
            </h2>
            <p className="text-[11px] sm:text-xs text-[var(--ink-secondary)]">
              المنهج الرسمي للوزارة · {manifest.units.length} وحدات
            </p>
          </div>
          <div className="text-end text-[11px] font-bold">
            <div className="text-[var(--state-mastery)]">
              {isUnitOffline ? 'جاهز أوفلاين ✓' : 'أوفلاين مدعوم ✓'}
            </div>
            {snapshot.examRemediationQueue.length > 0 && (
              <button
                type="button"
                onClick={() => navigate('#/practice/exam-remediation')}
                className="text-[var(--brand-rose)] underline mt-0.5"
              >
                علاج {snapshot.examRemediationQueue.length} أخطاء امتحان
              </button>
            )}
          </div>
        </div>

        {/* Unit Selector Tabs (All 4 Official MOE Units Verbatim) */}
        <div
          className="grid grid-cols-4 gap-1.5"
          role="tablist"
          aria-label="وحدات المنهج"
          data-guide="اختاري الوحدة اللي عايزة تذاكريها من منهج العلوم"
        >
          {manifest.units.map((u, idx) => {
            const active = idx === selectedUnitIdx;
            return (
              <button
                key={u.unitId}
                type="button"
                role="tab"
                aria-selected={active}
                onPointerDown={() => playTapSfx()}
                onClick={() => setSelectedUnitIdx(idx)}
                className={`min-h-[40px] sm:min-h-[44px] px-2 rounded-2xl border text-xs font-bold flex flex-col items-center justify-center tap-tactile ${
                  active
                    ? 'bg-[var(--brand-primary)] text-white border-transparent'
                    : 'bg-[var(--bg-surface)] text-[var(--ink-primary)] border-[var(--border-hairline)]'
                }`}
              >
                <span className="tabular-nums">Unit {u.officialOrder}</span>
                {u.status !== 'ready' && (
                  <span className="text-[9px] opacity-75">قريباً</span>
                )}
              </button>
            );
          })}
        </div>

        {/* Selected Unit Lesson List */}
        <div className="surface-card p-2.5 sm:p-3.5 space-y-1.5 sm:space-y-2">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-1.5">
            <div className="min-w-0">
              <div className="text-[10.5px] text-[var(--ink-secondary)] leading-tight">
                Unit {currentUnitMeta.officialOrder} · المنهج الرسمي
              </div>
              <h3 dir="ltr" className="text-sm sm:text-base font-extrabold text-[var(--ink-primary)] truncate text-start leading-tight mt-0.5">
                {currentUnitMeta.officialTitleVerbatim}
              </h3>
            </div>
            {isUnitReady && (
              <span className="text-[11px] font-bold text-[var(--brand-primary)] shrink-0 tabular-nums">
                {currentUnitMeta.lessons.length} دروس
              </span>
            )}
          </div>

          {isUnitReady ? (
            <div className="space-y-1.5">
              {currentUnitMeta.lessons.map((les) => {
                const done = snapshot.completedLessonIds.includes(les.lessonId);
                return (
                  <div
                    key={les.lessonId}
                    className="flex items-center justify-between gap-1.5 rounded-2xl bg-[var(--bg-subtle)]/75 px-2.5 py-1.5"
                  >
                    <button
                      type="button"
                      onPointerDown={() => {
                        sfxEngine.unlock();
                        playTapSfx();
                      }}
                      onClick={() => navigate(`#/lesson/${currentUnitMeta.unitId}/${les.lessonId}`)}
                      className="flex-1 min-w-0 flex items-center gap-2 text-start min-h-[40px]"
                    >
                      <span
                        className={`w-7 h-7 sm:w-8 sm:h-8 rounded-xl shrink-0 flex items-center justify-center text-xs font-extrabold tabular-nums ${
                          done
                            ? 'bg-[var(--state-mastery)] text-white'
                            : 'bg-[var(--bg-surface)] text-[var(--brand-primary)] border border-[var(--border-hairline)]'
                        }`}
                      >
                        {done ? <CheckCircle2 className="w-4 h-4" /> : les.officialOrder}
                      </span>
                      <div className="min-w-0">
                        <div dir="ltr" className="text-xs sm:text-sm font-bold text-[var(--ink-primary)] truncate text-start leading-snug">
                          {les.officialTitleVerbatim}
                        </div>
                        <div className="text-[10.5px] text-[var(--ink-secondary)] tabular-nums leading-tight">
                          ص {les.textbookPages[0]}–{les.textbookPages[1]}
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onPointerDown={() => {
                          sfxEngine.unlock();
                          playTapSfx();
                        }}
                        onClick={() => navigate(`#/lesson/${currentUnitMeta.unitId}/${les.lessonId}`)}
                        aria-label={`شرح ${les.officialTitleVerbatim}`}
                        className="min-h-[38px] px-2.5 rounded-xl bg-[var(--bg-surface)] text-[var(--brand-primary)] text-xs font-bold border border-[var(--border-hairline)] flex items-center gap-1 tap-tactile"
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                        شرح
                      </button>
                      <button
                        type="button"
                        onPointerDown={() => {
                          sfxEngine.unlock();
                          playTapSfx();
                        }}
                        onClick={() => navigate(`#/practice/${les.lessonId}`)}
                        aria-label={`تدريب ${les.officialTitleVerbatim}`}
                        className="min-h-[38px] px-2.5 rounded-xl bg-[var(--brand-primary-soft)] text-[var(--brand-primary)] text-xs font-bold flex items-center gap-1 tap-tactile"
                      >
                        <Flame className="w-3.5 h-3.5" />
                        تدريب
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="py-4 text-center space-y-2">
              <Lock className="w-7 h-7 text-[var(--ink-secondary)] mx-auto opacity-70" />
              <div className="text-sm font-bold text-[var(--ink-primary)]">
                دروس الوحدة دي بتتجهّزلك يا سندريلا
              </div>
              <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                فهرس دروس <bdi dir="ltr" className="font-semibold">{currentUnitMeta.officialTitleVerbatim}</bdi> ({currentUnitMeta.lessons.length} دروس) جاهز وموثّق، وهتتفتحلك قريب أوي أول ما تتحمل.
              </p>
            </div>
          )}
        </div>
      </div>
    </Shell>
  );
};
