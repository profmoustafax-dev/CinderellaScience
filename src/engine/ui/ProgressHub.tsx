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
 * Clean English controls & badges.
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
      title="Progress & Offline"
      subtitle="Mastery · Offline Storage · Backup"
      showBack
      stageKey={`progress-${tab}`}
      bottomZone={
        <div className="grid grid-cols-3 gap-2" dir="ltr">
          <button
            type="button"
            onClick={() => {
              playTapSfx();
              setTab('constellation');
            }}
            className={`min-h-[48px] rounded-2xl text-xs font-bold tap-tactile ${
              tab === 'constellation'
                ? 'bg-[var(--brand-primary)] text-white'
                : 'bg-[var(--bg-subtle)] text-[var(--ink-primary)]'
            }`}
          >
            Mastery
          </button>
          <button
            type="button"
            onClick={() => {
              playTapSfx();
              setTab('offline');
            }}
            className={`min-h-[48px] rounded-2xl text-xs font-bold tap-tactile ${
              tab === 'offline'
                ? 'bg-[var(--brand-primary)] text-white'
                : 'bg-[var(--bg-subtle)] text-[var(--ink-primary)]'
            }`}
          >
            Offline &amp; App
          </button>
          <button
            type="button"
            onClick={() => {
              playTapSfx();
              setTab('backup');
            }}
            className={`min-h-[48px] rounded-2xl text-xs font-bold tap-tactile ${
              tab === 'backup'
                ? 'bg-[var(--brand-primary)] text-white'
                : 'bg-[var(--bg-subtle)] text-[var(--ink-primary)]'
            }`}
          >
            Backup
          </button>
        </div>
      }
    >
      {tab === 'constellation' && (
        <div className="w-full space-y-3" dir="ltr">
          <div className="grid grid-cols-3 gap-2">
            <div className="surface-card p-3 text-center">
              <div className="text-xl font-extrabold text-[var(--brand-primary)] tabular-nums">
                {snapshot.weeklyActiveDays.length}
              </div>
              <div className="text-[11px] font-semibold text-[var(--ink-secondary)]">Active Days</div>
            </div>
            <div className="surface-card p-3 text-center">
              <div className="text-xl font-extrabold text-[var(--state-mastery)] tabular-nums">
                {proceedCount}/{kcList.length || 1}
              </div>
              <div className="text-[11px] font-semibold text-[var(--ink-secondary)]">Ready</div>
            </div>
            <div className="surface-card p-3 text-center">
              <div className="text-xl font-extrabold text-[var(--brand-rose)] tabular-nums">
                {excellenceCount}
              </div>
              <div className="text-[11px] font-semibold text-[var(--ink-secondary)]">Excellence</div>
            </div>
          </div>

          <div className="surface-card p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-[var(--ink-primary)] flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-[var(--brand-primary)]" />
                Curriculum Skills
              </span>
              <span className="text-[11px] text-[var(--ink-secondary)]">Proceed vs Excellence</span>
            </div>

            <div className="space-y-2">
              {kcList.slice(0, 8).map((kc) => {
                const st = snapshot.kcStates[kc.kcId];
                const pct = st ? Math.round(sigmoid(st.theta) * 100) : 0;
                const gateText =
                  st?.gate === 'EXCELLENCE_MASTERED'
                    ? 'Excellence ★'
                    : st?.gate === 'PROCEED'
                      ? 'Ready ✓'
                      : st?.gate === 'GAP'
                        ? 'Needs Practice'
                        : st?.gate === 'LEARNING'
                          ? 'In Progress'
                          : 'New';
                return (
                  <div key={kc.kcId} className="space-y-1">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="font-bold text-[var(--ink-primary)] truncate">{kc.titleEn}</span>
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
        <div className="w-full space-y-3" dir="ltr">
          <div className="surface-card p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold text-sm text-[var(--ink-primary)]">
                <HardDrive className="w-4 h-4 text-[var(--brand-primary)]" />
                <span>Offline Units</span>
              </div>
              <span className="text-[11px] font-bold text-[var(--state-mastery)]">
                100% Offline Ready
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
                        Unit {u.officialOrder}: {u.officialTitleVerbatim}
                      </div>
                      <div className="text-[11px] text-[var(--ink-secondary)]">
                        {isReady ? 'Cached Offline ✓' : 'Tap to save offline (~2 MB)'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        playTapSfx();
                        void downloadUnitOffline(u.unitId);
                      }}
                      data-guide="يحفظ الوحدة كاملة على موبايلك لتشتغل بدون إنترنت"
                      className="min-h-[40px] px-3 rounded-xl bg-[var(--brand-primary)] text-white text-xs font-bold flex items-center gap-1 shrink-0 tap-tactile"
                    >
                      {isReady ? <CheckCircle2 className="w-4 h-4" /> : <Download className="w-4 h-4" />}
                      {isReady ? 'Update' : 'Download'}
                    </button>
                  </div>
                );
              })}

            <button
              type="button"
              onClick={() => {
                playTapSfx();
                void purgeAudioCache();
              }}
              data-guide="يمسح الملفات الصوتية فقط لتوفير المساحة مع الحفاظ على 100% من تقدمك"
              className="w-full min-h-[46px] rounded-2xl bg-[var(--bg-subtle)] text-[var(--state-retry)] text-xs font-bold flex items-center justify-center gap-2 border border-[var(--border-hairline)] tap-tactile"
            >
              <Trash2 className="w-4 h-4" />
              Clear Audio Cache (Keeps All Progress)
            </button>
          </div>

          <div className="surface-card p-4 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-[var(--ink-primary)]">
                <Smartphone className="w-4 h-4 text-[var(--brand-rose)]" />
                <span>Install App on Home Screen</span>
              </div>
              {isInstalled && (
                <span className="text-xs font-bold text-[var(--state-mastery)]">Installed ✓</span>
              )}
            </div>

            {!isInstalled && isInstallable && (
              <button
                type="button"
                onClick={() => {
                  playTapSfx();
                  void install();
                }}
                className="w-full min-h-[48px] rounded-2xl bg-[var(--brand-primary)] text-white text-sm font-bold tap-tactile"
              >
                Install Cinderella App
              </button>
            )}

            {!isInstalled && (isIOS || !isInstallable) && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    playTapSfx();
                    setShowIOSCard((v) => !v);
                  }}
                  className="w-full min-h-[44px] rounded-2xl bg-[var(--bg-subtle)] text-[var(--ink-primary)] text-xs font-bold flex items-center justify-center gap-2"
                >
                  <Share className="w-4 h-4 text-[var(--brand-primary)]" />
                  iPhone (Safari) Install Guide
                </button>
                {showIOSCard && (
                  <div dir="rtl" className="rounded-xl bg-[var(--bg-subtle)] p-3 text-xs text-[var(--ink-secondary)] leading-relaxed">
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
        <div className="w-full space-y-3" dir="ltr">
          <div className="surface-card p-4 space-y-3">
            <h3 className="text-sm font-extrabold text-[var(--ink-primary)]">
              Progress Backup (JSON)
            </h3>
            <p dir="rtl" className="text-xs text-[var(--ink-secondary)] leading-relaxed">
              كل تقدمك محفوظ محلياً على الجهاز في قاعدة بيانات IndexedDB محمية بـ 5 لقطات CRC32. تقدري تحفظي ملف نسخة احتياطية في أي وقت وترجعيه بضغطة واحدة.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void handleExport()}
                data-guide="تصدير ملف نسخة احتياطية كامل لتقدمك"
                className="min-h-[48px] rounded-2xl bg-[var(--brand-primary)] text-white text-xs font-bold flex items-center justify-center gap-1.5 tap-tactile"
              >
                <Download className="w-4 h-4" />
                Export Backup
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                data-guide="استرجاع تقدمك من ملف نسخة احتياطية سابق"
                className="min-h-[48px] rounded-2xl bg-[var(--bg-subtle)] text-[var(--ink-primary)] text-xs font-bold flex items-center justify-center gap-1.5 border border-[var(--border-hairline)] tap-tactile"
              >
                <Upload className="w-4 h-4" />
                Restore Backup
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
            onClick={() => {
              playTapSfx();
              navigate('#/diagnostic');
            }}
            className="w-full min-h-[48px] rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-xs font-bold text-[var(--ink-primary)] tap-tactile"
          >
            Retake My Map (Foundation Check)
          </button>
        </div>
      )}
    </Shell>
  );
};
