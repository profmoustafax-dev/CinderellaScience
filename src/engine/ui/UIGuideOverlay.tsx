import React, { useEffect, useState } from 'react';
import { Volume2, X } from 'lucide-react';
import { audioArbitrator } from '../audio/AudioArbitrator';
import { playTapSfx } from '../audio/sfx';

/**
 * LAW 18 — Permanent Offline-Ready `؟` UI Guide Overlay
 * Scans `[data-guide]` elements strictly on the CURRENT page only.
 * In Exam Mode, explains UI controls only — never scientific content.
 */

interface GuideSpot {
  text: string;
  label: string;
  rect: DOMRect;
}

interface UIGuideOverlayProps {
  open: boolean;
  onClose: () => void;
  isExamMode: boolean;
}

export const UIGuideOverlay: React.FC<UIGuideOverlayProps> = ({ open, onClose, isExamMode }) => {
  const [spots, setSpots] = useState<GuideSpot[]>([]);
  const [isSpeakingGuide, setIsSpeakingGuide] = useState(false);

  useEffect(() => {
    return audioArbitrator.subscribe((st) => {
      setIsSpeakingGuide(st.channel === 'guide' && st.isPlaying);
    });
  }, []);

  useEffect(() => {
    if (!open) return;
    const nodes = Array.from(document.querySelectorAll<HTMLElement>('[data-guide]'));
    const visible: GuideSpot[] = [];
    for (const el of nodes) {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0 && rect.top >= 0 && rect.bottom <= window.innerHeight + 10) {
        const text = el.getAttribute('data-guide') || '';
        const label = (el.getAttribute('aria-label') || el.innerText || 'زر').trim().slice(0, 26);
        if (text) visible.push({ text, label, rect });
      }
      if (visible.length >= 4) break;
    }
    setSpots(visible);
  }, [open]);

  if (!open) return null;

  const handleClose = () => {
    if (isSpeakingGuide) audioArbitrator.stopAll();
    onClose();
  };

  const speakGuide = () => {
    playTapSfx();
    if (isSpeakingGuide) {
      audioArbitrator.stopAll();
      return;
    }
    const h = window.location.hash || '#/';
    const guideAudio = h.startsWith('#/lesson/')
      ? 'audio/guide/lesson.m4a'
      : h.startsWith('#/practice/')
        ? 'audio/guide/practice.m4a'
        : h.startsWith('#/exam/')
          ? 'audio/guide/exam.m4a'
          : 'audio/guide/home.m4a';
    const summary =
      spots.length > 0
        ? spots.map((s) => `${s.label}: ${s.text}`).join('. ')
        : 'أهلاً يا سندريلا! كل الأزرار اللي قدامك بسيطة — اختاري اللي عايزاه وهتلاقي الخطوة اللي بعدها واضحة.';
    void audioArbitrator.playGuideLine(summary, guideAudio);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#151226]/70 backdrop-blur-xs flex flex-col justify-end p-4"
      onClick={handleClose}
      role="dialog"
      aria-modal="true"
      aria-label="دليل الشاشة"
    >
      {/* Spotlight rings around live controls on current screen */}
      {spots.map((s, idx) => (
        <div
          key={idx}
          className="pointer-events-none fixed rounded-2xl border-2 border-[#F2A74B] shadow-[0_0_0_4px_rgba(242,167,75,0.22)]"
          style={{
            top: Math.max(4, s.rect.top - 4),
            left: Math.max(4, s.rect.left - 4),
            width: s.rect.width + 8,
            height: s.rect.height + 8,
          }}
        >
          <span className="absolute -top-3 -end-2 w-6 h-6 rounded-full bg-[#F2A74B] text-[#151226] text-xs font-extrabold flex items-center justify-center tabular-nums">
            {idx + 1}
          </span>
        </div>
      ))}

      <div
        className="surface-card w-full max-w-md max-h-[82dvh] overflow-y-auto mx-auto p-4 space-y-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-[var(--ink-primary)]">
              دليل الشاشة الحالية
            </h2>
            <p className="text-xs text-[var(--ink-secondary)]">
              {isExamMode
                ? 'شرح أزرار شاشة الامتحان بس من غير أي تلميحات علمية'
                : 'بصة سريعة على الأزرار اللي قدامك دلوقتي'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              playTapSfx();
              handleClose();
            }}
            aria-label="اقفلي الدليل"
            className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center bg-[var(--bg-subtle)] text-[var(--ink-primary)]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <ol className="space-y-2">
          {spots.map((s, idx) => (
            <li key={idx} className="flex items-start gap-2.5 text-sm">
              <span className="shrink-0 w-6 h-6 rounded-lg bg-[var(--brand-primary-soft)] text-[var(--brand-primary)] font-bold text-xs flex items-center justify-center tabular-nums mt-0.5">
                {idx + 1}
              </span>
              <div className="min-w-0">
                <span className="font-bold text-[var(--ink-primary)]">{s.label}: </span>
                <span className="text-[var(--ink-secondary)]">{s.text}</span>
              </div>
            </li>
          ))}
          {spots.length === 0 && (
            <li className="text-sm text-[var(--ink-secondary)]">
              استخدمي الأزرار اللي تحت في الشاشة عشان تتنقلي بكل سهولة، أو ارجعي للرئيسية من فوق.
            </li>
          )}
        </ol>

        <div className="flex items-center gap-2 pt-1">
          {!isExamMode && (
            <button
              type="button"
              onClick={speakGuide}
              className="flex-1 min-h-[48px] rounded-2xl bg-[var(--brand-primary)] text-white font-bold text-sm flex items-center justify-center gap-2 tap-tactile"
            >
              <Volume2 className={`w-4 h-4 ${isSpeakingGuide ? 'animate-pulse' : ''}`} />
              {isSpeakingGuide ? 'إيقاف القراءة' : 'اسمعي شرح الشاشة'}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              playTapSfx();
              handleClose();
            }}
            className="flex-1 min-h-[48px] rounded-2xl bg-[var(--bg-subtle)] text-[var(--ink-primary)] font-bold text-sm tap-tactile"
          >
            فهمت، كمّلي
          </button>
        </div>
      </div>
    </div>
  );
};
