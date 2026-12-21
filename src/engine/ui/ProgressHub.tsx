import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  HardDrive,
  Share,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { Shell } from './Shell';
import { useEngineStore } from '../store/useEngineStore';
import { usePWAInstall } from '../pwa/usePWAInstall';
import { workerClient } from '../workers/workerClient';
import { playTapSfx } from '../audio/sfx';
import { sigmoid } from '../adaptive/core';

/**
 * Private Mastery Constellation + Offline Storage Manager + Backup/Restore + iOS Install Guide
 * Zero public leaderboards, zero punitive streaks — weekly rhythm & honest offline status.
 */

export const ProgressHub: React.FC = () => {
  const {
    manifest,
    kcGraph,
    snapshot,
    offlineUnits,
    downloadUnitOffline,
    purgeAudioCache,
    importBackupJson,
    navigate,
    showToast,
  } = useEngineStore();

  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [tab, setTab] = useState<'constellation' | 'offline' | 'backup'>('constellation');
  const [showIOSCard, setShowIOSCard] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const kcList = Object.values(kcGraph).filter((k) => k.level === 'prep1');
  const proceedCount = kcList.filter(
    (k) => snapshot.kcStates[k.kcId]?.gate === 'PROCEED' || snapshot.kcStates[k.kcId]?.gate === 'EXCELLENCE_MASTERED'
  ).length;
  const excellenceCount = kcList.filter(
    (k) => snapshot.kcStates[k.kcId]?.gate === 'EXCELLENCE_MASTERED'
  ).length;

  const handleExport = async () => {
    playTapSfx();
    const json = await workerClient.exportBackup();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cinderella-progress-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('تم حفظ ملف النسخة الاحتياطية على جهازك ✓');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      await importBackupJson(text);
    } catch {
      showToast('الملف غير صالح — اختاري ملف نسخة احتياطية من سندريلا.');
    }
    e.target.value = '';
  };

  return (
    <Shell
      title="تقدمي والأوفلاين"
      subtitle="كوكبة الإتقان والنسخ الاحتياطي"
      showBack
      stageKey={`progress-${tab}`}
      bottomZone={
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onPointerDown={() => playTapSfx()}
            onClick={() => setTab('constellation')}
            className={`min-h-[48px] rounded-2xl text-xs font-bold ${
              tab === 'constellation'
                ? 'bg-[var(--brand-primary)] text-white'
                : 'bg-[var(--bg-subtle)] text-[var(--ink-primary)]'
            }`}
          >
            كوكبة الإتقان
          </button>
          <button
            type="button"
            onPointerDown={() => playTapSfx()}
            onClick={() => setTab('offline')}
            className={`min-h-[48px] rounded-2xl text-xs font-bold ${
              tab === 'offline'
                ? 'bg-[var(--brand-primary)] text-white'
                : 'bg-[var(--bg-subtle)] text-[var(--ink-primary)]'
            }`}
          >
            الأوفلاين والتثبيت
          </button>
          <button
            type="button"
            onPointerDown={() => playTapSfx()}
            onClick={() => setTab('backup')}
            className={`min-h-[48px] rounded-2xl text-xs font-bold ${
              tab === 'backup'
                ? 'bg-[var(--brand-primary)] text-white'
                : 'bg-[var(--bg-subtle)] text-[var(--ink-primary)]'
            }`}
          >
            النسخ الاحتياطي
          </button>
        </div>
      }
    >
      {tab === 'constellation' && (
        <div className="w-full space-y-3">
          <div className="grid grid-cols-3 gap-2">
            <div className="surface-card p-3 text-center">
              <div className="text-xl font-extrabold text-[var(--brand-primary)] tabular-nums">
                {snapshot.weeklyActiveDays.length}
              </div>
              <div className="text-[11px] text-[var(--ink-secondary)]">أيام نشاط أسبوعي</div>
            </div>
            <div className="surface-card p-3 text-center">
              <div className="text-xl font-extrabold text-[var(--state-mastery)] tabular-nums">
                {proceedCount}/{kcList.length || 1}
              </div>
              <div className="text-[11px] text-[var(--ink-secondary)]">جاهزة للمتابعة</div>
            </div>
            <div className="surface-card p-3 text-center">
              <div className="text-xl font-extrabold text-[var(--brand-rose)] tabular-nums">
                {excellenceCount}
              </div>
              <div className="text-[11px] text-[var(--ink-secondary)]">إتقان امتياز</div>
            </div>
          </div>

          <div className="surface-card p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-[var(--ink-primary)] flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-[var(--brand-primary)]" />
                نجوم مهارات المنهج
              </span>
              <span className="text-[11px] text-[var(--ink-secondary)]">بوابة المتابعة vs الامتياز</span>
            </div>

            <div className="space-y-1.5">
              {kcList.slice(0, 6).map((kc) => {
                const st = snapshot.kcStates[kc.kcId];
                const pct = st ? Math.round(sigmoid(st.theta) * 100) : 0;
                const gateText =
                  st?.gate === 'EXCELLENCE_MASTERED'
                    ? 'امتياز ★'
                    : st?.gate === 'PROCEED'
                      ? 'جاهزة ✓'
                      : st?.gate === 'GAP'
                        ? 'محتاجة تثبيت'
                        : st?.gate === 'LEARNING'
                          ? 'في التقدم'
                          : 'جديدة';
                return (
                  <div key={kc.kcId} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-[var(--ink-primary)] truncate">{kc.titleAr}</span>
                      <span className="text-[11px] font-semibold text-[var(--ink-secondary)] shrink-0 tabular-nums">
                        {gateText} · {pct}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[var(--brand-primary)]"
                        style={{ width: `${Math.max(4, pct)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {tab === 'offline' && (
        <div className="w-full space-y-3">
          <div className="surface-card p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-sm text-[var(--ink-primary)]">
                <HardDrive className="w-4 h-4 text-[var(--brand-primary)]" />
                <span>تحميل الوحدات للمذاكرة أوفلاين</span>
              </div>
              <span className="text-[11px] font-bold text-[var(--state-mastery)]">
                100% يعمل بدون إنترنت
              </span>
            </div>

            {(manifest?.units ?? [])
              .filter((u) => u.status === 'ready')
              .map((u) => {
                const isReady = Boolean(offlineUnits[u.unitId]);
                return (
                  <div
                    key={u.unitId}
                    className="flex items-center justify-between gap-2 rounded-2xl bg-[var(--bg-subtle)] px-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[var(--ink-primary)] truncate">
                        {u.officialTitleVerbatim}
                      </div>
                      <div className="text-[11px] text-[var(--ink-secondary)]">
                        {isReady ? 'جاهزة أوفلاين ✓' : 'دوسي عشان تحمّليها (~3 MB)'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onPointerDown={() => playTapSfx()}
                      onClick={() => void downloadUnitOffline(u.unitId)}
                      data-guide="يحفظ الوحدة كاملة على موبايلك لتشتغل بدون إنترنت"
                      className="min-h-[42px] px-3 rounded-xl bg-[var(--brand-primary)] text-white text-xs font-bold flex items-center gap-1 shrink-0"
                    >
                      {isReady ? <CheckCircle2 className="w-4 h-4" /> : <Download className="w-4 h-4" />}
                      {isReady ? 'تحديث' : 'حمّلي للأوفلاين'}
                    </button>
                  </div>
                );
              })}

            <button
              type="button"
              onPointerDown={() => playTapSfx()}
              onClick={() => void purgeAudioCache()}
              data-guide="يمسح الملفات الصوتية فقط لتوفير المساحة مع الحفاظ على 100% من تقدمك"
              className="w-full min-h-[46px] rounded-2xl bg-[var(--bg-subtle)] text-[var(--state-retry)] text-xs font-bold flex items-center justify-center gap-2 border border-[var(--border-hairline)]"
            >
              <Trash2 className="w-4 h-4" />
              حذف الصوتيات فقط (يحفظ كل درجاتك وتقدمك)
            </button>
          </div>

          {/* PWA Install & iOS Add to Home Screen Guide Card */}
          <div className="surface-card p-4 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-[var(--ink-primary)]">
                <Smartphone className="w-4 h-4 text-[var(--brand-rose)]" />
                <span>تثبيت التطبيق على الشاشة الرئيسية</span>
              </div>
              {isInstalled && (
                <span className="text-xs font-bold text-[var(--state-mastery)]">مثبّت ✓</span>
              )}
            </div>

            {!isInstalled && isInstallable && (
              <button
                type="button"
                onClick={() => void install()}
                className="w-full min-h-[48px] rounded-2xl bg-[var(--brand-primary)] text-white text-sm font-bold"
              >
                ثبّتي تطبيق سندريلا دلوقتي
              </button>
            )}

            {!isInstalled && (isIOS || !isInstallable) && (
              <>
                <button
                  type="button"
                  onClick={() => setShowIOSCard((v) => !v)}
                  className="w-full min-h-[44px] rounded-2xl bg-[var(--bg-subtle)] text-[var(--ink-primary)] text-xs font-bold flex items-center justify-center gap-2"
                >
                  <Share className="w-4 h-4 text-[var(--brand-primary)]" />
                  طريقة التثبيت على آيفون (Safari) لحفظ بياناتك للأبد
                </button>
                {showIOSCard && (
                  <div className="rounded-xl bg-[var(--bg-subtle)] p-3 text-xs text-[var(--ink-secondary)] leading-relaxed">
                    ١) دوسي على زرار المشاركة <strong>Share</strong> تحت في متصفح Safari.<br />
                    ٢) اختاري <strong>Add to Home Screen</strong> (إضافة إلى الشاشة الرئيسية).<br />
                    ٣) افتحي التطبيق من الأيقونة الجديدة عشان بياناتك تفضل محفوظة أوفلاين دايماً.
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {tab === 'backup' && (
        <div className="w-full space-y-3">
          <div className="surface-card p-4 space-y-3">
            <h3 className="text-sm font-extrabold text-[var(--ink-primary)]">
              نسخة احتياطية لتقدم سندريلا (JSON)
            </h3>
            <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
              كل تقدمك محفوظ محلياً على الجهاز في قاعدة بيانات IndexedDB محمية بـ 5 لقطات CRC32. تقدري تحفظي ملف نسخة احتياطية في أي وقت وترجعيه بضغطة واحدة.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void handleExport()}
                data-guide="تصدير ملف نسخة احتياطية كامل لتقدمك"
                className="min-h-[48px] rounded-2xl bg-[var(--brand-primary)] text-white text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <Download className="w-4 h-4" />
                حفظ نسخة
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                data-guide="استرجاع تقدمك من ملف نسخة احتياطية سابق"
                className="min-h-[48px] rounded-2xl bg-[var(--bg-subtle)] text-[var(--ink-primary)] text-xs font-bold flex items-center justify-center gap-1.5 border border-[var(--border-hairline)]"
              >
                <Upload className="w-4 h-4" />
                استرجاع نسخة
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json"
                onChange={(e) => void handleImportFile(e)}
                className="hidden"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => navigate('#/diagnostic')}
            className="w-full min-h-[48px] rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-xs font-bold text-[var(--ink-primary)]"
          >
            إعادة رسم خريطتك الذكية (فحص الأساسيات)
          </button>
        </div>
      )}
    </Shell>
  );
};
