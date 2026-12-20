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
              data-guide="يبدأ جولتك الذكية اليومية لمدة 12 دقيقة أو خريطتك الذكية لأول مرة"
              className="flex-1 min-h-[52px] rounded-2xl bg-[var(--brand-primary)] text-white font-bold text-sm flex items-center justify-center gap-2 tap-tactile"
            >
              <Play className="w-4 h-4 fill-current" />
              {snapshot.diagnosticCompleted ? 'ابدئي المذاكرة (12 دقيقة)' : 'ابدئي المذاكرة — خريطتك الذكية'}
            </button>

            {unitExam && (
              <button
                type="button"
                onPointerDown={() => {
                  sfxEngine.unlock();
                  playTapSfx();
                }}
                onClick={() => navigate(`#/exam/${manifest.subjectId}/${unitExam.examId}`)}
                data-guide="يدخلك في محاكي الامتحان الرسمي لهذه الوحدة بدرجات الوزارة الحقيقية"
                className="min-h-[52px] px-3.5 rounded-2xl bg-[var(--bg-subtle)] text-[var(--ink-primary)] font-bold text-xs flex items-center gap-1.5 border border-[var(--border-hairline)] tap-tactile shrink-0"
              >
                <ClipboardCheck className="w-4 h-4 text-[var(--brand-rose)]" />
                امتحان U{currentUnitMeta.officialOrder}
              </button>
            )}
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onPointerDown={() => playTapSfx()}
              onClick={() => navigate('#/diagnostic')}
              className="min-h-[34px] rounded-xl text-[11px] font-bold text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] flex items-center justify-center gap-1"
            >
              <Compass className="w-3.5 h-3.5" /> خريطتك
            </button>
            <button
              type="button"
              onPointerDown={() => playTapSfx()}
              onClick={() => navigate('#/progress')}
              data-guide="يعرض كوكبة الإتقان وإعدادات الأوفلاين والنسخ الاحتياطي"
              className="min-h-[34px] rounded-xl text-[11px] font-bold text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] flex items-center justify-center gap-1"
            >
              <Award className="w-3.5 h-3.5" /> تقدمي والأوفلاين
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
                <Sparkles className="w-3.5 h-3.5" /> امتحان الترم
              </button>
            ) : !isInstalled && isInstallable ? (
              <button
                type="button"
                onClick={() => void install()}
                className="min-h-[34px] rounded-xl text-[11px] font-bold text-[var(--brand-primary)] bg-[var(--brand-primary-soft)] flex items-center justify-center gap-1"
              >
                <Download className="w-3.5 h-3.5" /> تثبيت التطبيق
              </button>
            ) : (
              <button
                type="button"
                onPointerDown={() => playTapSfx()}
                onClick={() => navigate('#/practice/sprint')}
                className="min-h-[34px] rounded-xl text-[11px] font-bold text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] flex items-center justify-center gap-1"
              >
                <Sparkles className="w-3.5 h-3.5" /> تدريب سريع
              </button>
            )}
          </div>
        </div>
      }
    >
      <div className="w-full space-y-2.5">
        {/* Greeting + Honest Offline Status */}
        <div className="flex items-center justify-between px-1">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-[var(--ink-primary)]">
              أهلاً يا سندريلا
            </h2>
            <p className="text-xs text-[var(--ink-secondary)]">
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
          data-guide="اختاري الوحدة من منهج العلوم الرسمي للترم الأول"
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
                className={`min-h-[44px] px-2 rounded-2xl border text-xs font-bold flex flex-col items-center justify-center tap-tactile ${
                  active
                    ? 'bg-[var(--brand-primary)] text-white border-transparent'
                    : 'bg-[var(--bg-surface)] text-[var(--ink-primary)] border-[var(--border-hairline)]'
                }`}
              >
                <span className="tabular-nums">Unit {u.officialOrder}</span>
                {u.status !== 'ready' && (
                  <span className="text-[9px] opacity-75">جاهز للتحميل لاحقاً</span>
                )}
              </button>
            );
          })}
        </div>

        {/* Selected Unit Lesson List */}
        <div className="surface-card p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-2">
            <div className="min-w-0">
              <div className="text-[11px] text-[var(--ink-secondary)]">
                Unit {currentUnitMeta.officialOrder} · المنهج الرسمي
              </div>
              <h3 dir="ltr" className="text-sm sm:text-base font-extrabold text-[var(--ink-primary)] truncate text-start">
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
                    className="flex items-center justify-between gap-2 rounded-2xl bg-[var(--bg-subtle)]/75 px-3 py-2"
                  >
                    <button
                      type="button"
                      onPointerDown={() => {
                        sfxEngine.unlock();
                        playTapSfx();
                      }}
                      onClick={() => navigate(`#/lesson/${currentUnitMeta.unitId}/${les.lessonId}`)}
                      className="flex-1 min-w-0 flex items-center gap-2.5 text-start min-h-[44px]"
                    >
                      <span
                        className={`w-8 h-8 rounded-xl shrink-0 flex items-center justify-center text-xs font-extrabold tabular-nums ${
                          done
                            ? 'bg-[var(--state-mastery)] text-white'
                            : 'bg-[var(--bg-surface)] text-[var(--brand-primary)] border border-[var(--border-hairline)]'
                        }`}
                      >
                        {done ? <CheckCircle2 className="w-4 h-4" /> : les.officialOrder}
                      </span>
                      <div className="min-w-0">
                        <div dir="ltr" className="text-xs sm:text-sm font-bold text-[var(--ink-primary)] truncate text-start">
                          {les.officialTitleVerbatim}
                        </div>
                        <div className="text-[11px] text-[var(--ink-secondary)] tabular-nums">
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
                        className="min-h-[40px] px-2.5 rounded-xl bg-[var(--bg-surface)] text-[var(--brand-primary)] text-xs font-bold border border-[var(--border-hairline)] flex items-center gap-1 tap-tactile"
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
                        className="min-h-[40px] px-2.5 rounded-xl bg-[var(--brand-primary-soft)] text-[var(--brand-primary)] text-xs font-bold flex items-center gap-1 tap-tactile"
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
            <div className="py-5 text-center space-y-2">
              <Lock className="w-7 h-7 text-[var(--ink-secondary)] mx-auto opacity-70" />
              <div className="text-sm font-bold text-[var(--ink-primary)]">
                ملفات هذه الوحدة تُضاف في المرحلة القادمة
              </div>
              <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                فهرس دروس <bdi dir="ltr" className="font-semibold">{currentUnitMeta.officialTitleVerbatim}</bdi> موثّق بالكامل ({currentUnitMeta.lessons.length} دروس) وجاهز للتوليد فور طلب <bdi dir="ltr" className="font-mono font-bold">CONTINUE_UNIT_{currentUnitMeta.officialOrder}</bdi>.
              </p>
            </div>
          )}
        </div>
      </div>
    </Shell>
  );
};
