import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Mic, Square } from 'lucide-react';
import { apiHeaders, apiUrl } from '../../lib/apiConfig';
import { audioArbitrator } from '../audio/AudioArbitrator';
import { playTapSfx } from '../audio/sfx';
import { safeCommitGate } from '../adaptive/SafeCommitGate';

/**
 * Hybrid Voice-to-Text Answer Button (`VoiceInputButton.tsx`)
 * - Always paired alongside manual keyboard typing so Cinderella can dictate essay/open answers
 *   AND review/edit her exact spelling before submitting.
 * - Primary (Online, 100% Android + iOS): MediaRecorder -> POST /api/stt (Groq whisper-large-v3-turbo)
 * - Fallback (Offline / unsupported MediaRecorder): On-device Web SpeechRecognition
 * - Strict 20s recording cap + 14s network abort watchdog so it can NEVER hang.
 */

interface VoiceInputButtonProps {
  onTranscript: (text: string) => void;
  language?: 'en' | 'ar';
  promptHint?: string;
  stripTrailingPunct?: boolean;
  disabled?: boolean;
  compact?: boolean;
}

type RecStatus = 'idle' | 'recording' | 'transcribing';

interface SpeechRecLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onresult: ((ev: { results?: ArrayLike<ArrayLike<{ transcript?: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function getSpeechRecCtor(): (new () => SpeechRecLike) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecLike;
    webkitSpeechRecognition?: new () => SpeechRecLike;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function pickRecorderMime(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  return candidates.find((m) => MediaRecorder.isTypeSupported(m)) ?? '';
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Failed to read audio blob'));
    reader.readAsDataURL(blob);
  });
}

function cleanTranscript(raw: string, stripTrailingPunct: boolean): string {
  let out = raw.replace(/\s+/g, ' ').trim();
  if (stripTrailingPunct) {
    out = out.replace(/[.!?,،؟]+$/g, '').trim();
  }
  return out;
}

export const VoiceInputButton: React.FC<VoiceInputButtonProps> = ({
  onTranscript,
  language = 'en',
  promptHint,
  stripTrailingPunct = false,
  disabled = false,
  compact = false,
}) => {
  const [status, setStatus] = useState<RecStatus>('idle');
  const [seconds, setSeconds] = useState(0);
  const [noticeAr, setNoticeAr] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const speechRecRef = useRef<SpeechRecLike | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const tickRef = useRef<number | null>(null);
  const autoStopRef = useRef<number | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const showNotice = (msg: string) => {
    setNoticeAr(msg);
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setNoticeAr(null), 3500);
  };

  const cleanupTimersAndStreams = () => {
    if (tickRef.current) window.clearInterval(tickRef.current);
    if (autoStopRef.current) window.clearTimeout(autoStopRef.current);
    tickRef.current = null;
    autoStopRef.current = null;
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {}
      }
      streamRef.current = null;
    }
    safeCommitGate.releaseLock('INPUT_FOCUSED');
    audioArbitrator.setTypingActive(false);
  };

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
      try {
        speechRecRef.current?.stop();
      } catch {}
      try {
        if (recorderRef.current && recorderRef.current.state !== 'inactive') {
          recorderRef.current.stop();
        }
      } catch {}
      cleanupTimersAndStreams();
    };
  }, []);

  const stopRecording = () => {
    playTapSfx();
    if (speechRecRef.current) {
      try {
        speechRecRef.current.stop();
      } catch {}
      speechRecRef.current = null;
      cleanupTimersAndStreams();
      setStatus('idle');
      return;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {
        cleanupTimersAndStreams();
        setStatus('idle');
      }
    }
  };

  const startBrowserSpeechFallback = () => {
    const Ctor = getSpeechRecCtor();
    if (!Ctor) {
      showNotice('التسجيل الصوتي محتاج إنترنت أو تقدري تكتبي بالكيبورد عادي.');
      setStatus('idle');
      cleanupTimersAndStreams();
      return;
    }

    try {
      const rec = new Ctor();
      rec.lang = language === 'ar' ? 'ar-EG' : 'en-US';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.continuous = false;

      let gotResult = false;
      rec.onresult = (ev) => {
        const transcript = ev.results?.[0]?.[0]?.transcript ?? '';
        const cleaned = cleanTranscript(transcript, stripTrailingPunct);
        if (cleaned) {
          gotResult = true;
          onTranscript(cleaned);
        }
      };
      rec.onerror = () => {
        showNotice('ما سمعناش صوت واضح — جرّبي تاني أو اكتبي بالكيبورد.');
      };
      rec.onend = () => {
        speechRecRef.current = null;
        cleanupTimersAndStreams();
        setStatus('idle');
        if (!gotResult) {
          showNotice('ما اتسجلش كلام — اضغطي Speak وتكلمي بصوت واضح.');
        }
      };

      speechRecRef.current = rec;
      setSeconds(0);
      setStatus('recording');
      tickRef.current = window.setInterval(() => setSeconds((s) => s + 1), 1000);
      autoStopRef.current = window.setTimeout(() => stopRecording(), 20_000);
      rec.start();
    } catch {
      cleanupTimersAndStreams();
      setStatus('idle');
      showNotice('المتصفح مش قادر يفتح الميكروفون — تقدري تكتبي عادي.');
    }
  };

  const startRecording = async () => {
    if (disabled || status === 'transcribing') return;
    playTapSfx();
    audioArbitrator.stopAll();
    audioArbitrator.setTypingActive(true);
    safeCommitGate.acquireLock('INPUT_FOCUSED');
    setNoticeAr(null);

    const canRecord =
      navigator.onLine &&
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      typeof MediaRecorder !== 'undefined';

    if (!canRecord) {
      startBrowserSpeechFallback();
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      streamRef.current = stream;
      chunksRef.current = [];

      const mimeType = pickRecorderMime();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        const finalMime = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: finalMime });
        chunksRef.current = [];
        recorderRef.current = null;
        cleanupTimersAndStreams();

        if (blob.size < 400) {
          setStatus('idle');
          showNotice('التسجيل قصير جداً — اضغطي Speak واتكلمي تاني.');
          return;
        }

        setStatus('transcribing');
        const ctrl = new AbortController();
        abortRef.current = ctrl;
        const timer = window.setTimeout(() => ctrl.abort(), 14_000);

        try {
          const audioBase64 = await blobToBase64(blob);
          const res = await fetch(apiUrl('/api/stt'), {
            method: 'POST',
            headers: apiHeaders(),
            body: JSON.stringify({
              audioBase64,
              mimeType: finalMime,
              language,
              promptHint,
            }),
            signal: ctrl.signal,
          });
          window.clearTimeout(timer);
          if (abortRef.current === ctrl) abortRef.current = null;

          if (!res.ok) {
            throw new Error(`STT HTTP ${res.status}`);
          }
          const data = (await res.json()) as { text?: string };
          const cleaned = cleanTranscript(data.text || '', stripTrailingPunct);
          if (cleaned) {
            onTranscript(cleaned);
          } else {
            showNotice('ما سمعناش كلام واضح — جرّبي تاني أو اكتبي عادي.');
          }
        } catch {
          window.clearTimeout(timer);
          if (abortRef.current === ctrl) abortRef.current = null;
          showNotice('تعذّر تحويل الصوت دلوقتي — تقدري تجرّبي تاني أو تكتبي بالكيبورد.');
        } finally {
          setStatus('idle');
        }
      };

      setSeconds(0);
      setStatus('recording');
      tickRef.current = window.setInterval(() => setSeconds((s) => s + 1), 1000);
      autoStopRef.current = window.setTimeout(() => stopRecording(), 20_000);
      recorder.start();
    } catch (err) {
      cleanupTimersAndStreams();
      const name = (err as DOMException)?.name || '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        showNotice('اسمحي للميكروفون من إعدادات المتصفح أو اكتبي الإجابة عادي.');
        setStatus('idle');
      } else {
        startBrowserSpeechFallback();
      }
    }
  };

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (status === 'recording') {
      stopRecording();
    } else if (status === 'idle') {
      void startRecording();
    }
  };

  return (
    <div className="inline-flex flex-col items-end gap-1 shrink-0" dir="ltr">
      <button
        type="button"
        disabled={disabled || status === 'transcribing'}
        onClick={handleClick}
        aria-label={status === 'recording' ? 'Stop voice recording' : 'Speak your answer'}
        data-guide="دوسي هنا عشان تقولي إجابتك بصوتك وتتحول لكتابة تلقائياً — وتقدري تعدّليها بالكيبورد"
        className={`inline-flex items-center justify-center gap-1.5 rounded-xl font-bold transition-all tap-tactile shrink-0 ${
          compact ? 'min-h-[34px] px-2.5 text-[11px]' : 'min-h-[38px] px-3 text-xs'
        } ${
          status === 'recording'
            ? 'bg-[var(--brand-rose)] text-white animate-pulse shadow-sm'
            : status === 'transcribing'
              ? 'bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]'
              : 'bg-[var(--brand-primary-soft)] text-[var(--brand-primary)] border border-[var(--brand-primary)]/25'
        } disabled:opacity-50`}
      >
        {status === 'recording' ? (
          <>
            <Square className="w-3.5 h-3.5 fill-current shrink-0" />
            <span>Stop {seconds}s</span>
          </>
        ) : status === 'transcribing' ? (
          <>
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            <span>Converting...</span>
          </>
        ) : (
          <>
            <Mic className="w-3.5 h-3.5 shrink-0" />
            <span>Speak</span>
          </>
        )}
      </button>
      {noticeAr && (
        <span dir="rtl" className="text-[11px] font-semibold text-[var(--state-retry)] max-w-[220px] text-end leading-tight">
          {noticeAr}
        </span>
      )}
    </div>
  );
};
