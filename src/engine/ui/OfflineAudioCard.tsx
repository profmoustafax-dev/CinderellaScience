import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Download, Loader2, Square, Trash2 } from 'lucide-react';
import { useEngineStore } from '../store/useEngineStore';
import { assetUrl } from '../../lib/apiConfig';
import {
  clearOfflineClips,
  downloadOfflineAudioPack,
  listOfflineClipKeys,
  type OfflineAudioItem,
} from '../audio/offlineAudioDb';

interface UnitJsonLite {
  lessons?: Array<{
    lessonId?: string;
    cards?: Array<{
      cardId?: string;
      id?: string;
      deepAudioUrl?: string;
      audioUrl?: string;
      audioScriptAr?: string;
      deepAudioScriptAr?: string;
    }>;
  }>;
}

export const OfflineAudioCard: React.FC = () => {
  const { manifest, units } = useEngineStore();
  const [savedCount, setSavedCount] = useState(0);
  const [downloading, setDownloading] = useState(false);
  const [currentLabel, setCurrentLabel] = useState('');
  const [failedCount, setFailedCount] = useState(0);
  const abortRef = useRef<AbortController | null>(null);

  const baseItems = useMemo<OfflineAudioItem[]>(() => {
    if (!manifest) return [];
    const out: OfflineAudioItem[] = [];
    const seen = new Set<string>();
    for (const u of manifest.units) {
      if (u.status !== 'ready') continue;
      for (const les of u.lessons) {
        const files = (les as { audioFiles?: string[] }).audioFiles ?? [];
        for (const f of files) {
          const cleanF = f.replace(/^\/+/, '');
          const relPath = cleanF.startsWith('subjects/')
            ? cleanF
            : `subjects/${manifest.subjectId}/${cleanF}`;
          const absUrl = assetUrl(relPath);
          if (!absUrl || seen.has(absUrl)) continue;
          seen.add(absUrl);
          const fileStem = cleanF.split('/').pop()?.replace(/\.m4a$/i, '') || les.lessonId;
          out.push({
            key: absUrl,
            label: `${les.officialTitleVerbatim} (${fileStem})`,
            staticUrl: absUrl,
            ttsMode: 'ar-EG',
          });
        }
      }
    }
    return out;
  }, [manifest]);

  useEffect(() => {
    void (async () => {
      const keys = new Set(await listOfflineClipKeys());
      setSavedCount(baseItems.filter((i) => keys.has(i.key)).length);
    })();
    return () => {
      abortRef.current?.abort();
    };
  }, [baseItems]);

  if (!manifest || baseItems.length === 0) return null;

  const isArabic = manifest.examLanguage === 'ar';
  const allReady = savedCount >= baseItems.length;
  const pct = Math.round((savedCount / baseItems.length) * 100);

  const enrichWithScripts = async (): Promise<OfflineAudioItem[]> => {
    const scriptByStem = new Map<string, string>();
    for (const u of manifest.units) {
      if (u.status !== 'ready') continue;
      let unitObj = units[u.unitId] as unknown as UnitJsonLite | undefined;
      if (!unitObj && u.dataFile) {
        try {
          const res = await fetch(assetUrl(`subjects/${manifest.subjectId}/${u.dataFile}`));
          if (res.ok) unitObj = (await res.json()) as UnitJsonLite;
        } catch {
          // Ignore
        }
      }
      for (const les of unitObj?.lessons ?? []) {
        for (const c of les.cards ?? []) {
          const cid = c.cardId || c.id || '';
          const script = (c.deepAudioScriptAr || c.audioScriptAr || '').trim();
          if (cid && script) {
            scriptByStem.set(cid, script);
          }
        }
      }
    }

    return baseItems.map((item) => {
      const stem = (item.staticUrl || '').split('/').pop()?.replace(/\.m4a$/i, '') || '';
      const ttsText = scriptByStem.get(stem);
      return ttsText ? { ...item, ttsText } : item;
    });
  };

  const handleDownload = async () => {
    if (downloading) {
      abortRef.current?.abort();
      setDownloading(false);
      return;
    }
    const ac = new AbortController();
    abortRef.current = ac;
    setDownloading(true);
    setFailedCount(0);
    try {
      const enriched = await enrichWithScripts();
      const res = await downloadOfflineAudioPack(
        enriched,
        (p) => {
          setSavedCount(p.done);
          setFailedCount(p.failed);
          setCurrentLabel(p.currentLabel);
        },
        ac.signal,
      );
      setSavedCount(res.done);
      setFailedCount(res.failed);
    } finally {
      setDownloading(false);
      setCurrentLabel('');
      abortRef.current = null;
    }
  };

  const handleClear = async () => {
    abortRef.current?.abort();
    setDownloading(false);
    await clearOfflineClips();
    setSavedCount(0);
    setFailedCount(0);
  };

  return (
    <div className="surface-card p-3 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2" dir="ltr">
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-1.5 text-xs font-extrabold text-[var(--ink-primary)]">
            {allReady ? (
              <CheckCircle2 className="w-4 h-4 text-[var(--state-mastery)] shrink-0" />
            ) : (
              <Download className="w-4 h-4 text-[var(--brand-primary)] shrink-0" />
            )}
            <span>{isArabic ? 'Offline Audio (الصوتيات للأوفلاين)' : 'Offline Audio (iPhone / PWA)'}</span>
          </div>
          <p className="text-[10.5px] text-[var(--ink-secondary)]">
            Saved on device: <span className="font-bold text-[var(--ink-primary)] tabular-nums">{savedCount}/{baseItems.length}</span> ({pct}%) · Safari → Share → Add to Home Screen
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => void handleDownload()}
            className={`min-h-[38px] px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 tap-tactile cursor-pointer ${
              downloading
                ? 'bg-amber-500/15 border border-amber-500/40 text-amber-700 dark:text-amber-300'
                : allReady
                  ? 'bg-[var(--state-mastery-soft)] text-[var(--state-mastery)]'
                  : 'bg-[var(--brand-primary)] text-white'
            }`}
          >
            {downloading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <Square className="w-3 h-3 fill-current" />
                <span>Stop ({savedCount}/{baseItems.length})</span>
              </>
            ) : allReady ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Ready Offline</span>
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" />
                <span>{savedCount > 0 ? 'Resume' : 'Download Audio'}</span>
              </>
            )}
          </button>

          {savedCount > 0 && !downloading && (
            <button
              type="button"
              onClick={() => void handleClear()}
              aria-label="Clear saved offline audio"
              className="min-h-[38px] min-w-[38px] rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[var(--ink-secondary)] inline-flex items-center justify-center tap-tactile cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {(downloading || savedCount > 0) && (
        <div className="space-y-1" dir="ltr">
          <div className="h-1.5 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden">
            <div
              className={`h-full transition-all duration-300 ${
                allReady ? 'bg-[var(--state-mastery)]' : 'bg-[var(--brand-primary)]'
              }`}
              style={{ width: `${pct}%` }}
            />
          </div>
          {downloading && currentLabel && (
            <p className="text-[10px] text-[var(--ink-secondary)] truncate">Saving: {currentLabel}</p>
          )}
          {failedCount > 0 && !downloading && (
            <p className="text-[10px] text-amber-600 dark:text-amber-300">
              {failedCount} clip(s) paused — tap Resume on Wi-Fi.
            </p>
          )}
        </div>
      )}
    </div>
  );
};
