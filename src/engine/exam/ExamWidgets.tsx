import React, { useEffect, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Slash, Undo2 } from 'lucide-react';
import type { PracticeItem, RigorLevel } from '../types';
import { RichText } from '../bidi/RichText';
import { VisualAnchor } from '../visuals/VisualAnchor';
import { MathUnitKeypad, TermKeyboard } from './CustomKeypads';
import { VoiceInputButton } from './VoiceInputButton';
import {
  gradeProblemSteps,
  gradeRubric,
  gradeTextMatch,
  gradeTrueFalseCorrection,
  type GradeResult,
} from '../grading/normalizer';
import { playTapSfx } from '../audio/sfx';
import { audioArbitrator } from '../audio/AudioArbitrator';
import { safeCommitGate } from '../adaptive/SafeCommitGate';

/**
 * All 10 Prep 1 Science Mobile-Native Question Widgets
 * - Clean English UI controls (100% pure LTR English in EXAM_LEVEL mode)
 * - Supports scientific figureAsset on MCQ/Complete/What-Happens AND real SVG imageAsset + interactive hotspots on diagram_label
 */

export interface WidgetSubmission {
  grade: GradeResult;
  rawSummary: string;
}

interface ExamWidgetProps {
  item: PracticeItem;
  rigor: RigorLevel;
  packBasePath?: string;
  disabled?: boolean;
  onTermTap?: (term: { v: string; arGloss: string; termKcId: string }) => void;
  onReadyChange?: (ready: boolean, getSubmission: () => WidgetSubmission) => void;
}

export const ExamWidget: React.FC<ExamWidgetProps> = ({
  item,
  rigor,
  packBasePath,
  disabled = false,
  onTermTap,
  onReadyChange,
}) => {
  const isExam = rigor === 'EXAM_LEVEL';

  // 1. MCQ state
  const [mcqSelected, setMcqSelected] = useState<string | null>(null);
  const [crossedOut, setCrossedOut] = useState<string[]>([]);

  // 2 & 3. Complete / Scientific Term state
  const [textVal, setTextVal] = useState('');
  const [showKeypad, setShowKeypad] = useState(false);

  // 4. True / False + Correction state
  const [tfTruth, setTfTruth] = useState<boolean | null>(null);
  const [tfWrongIdx, setTfWrongIdx] = useState<number | undefined>(undefined);
  const [tfCorrection, setTfCorrection] = useState('');

  // 5. Give Reason state
  const [reasonText, setReasonText] = useState('');
  const [selectedClauses, setSelectedClauses] = useState<string[]>([]);

  // 6. What Happens If state
  const [chosenDir, setChosenDir] = useState<string | null>(null);
  const [consequenceText, setConsequenceText] = useState('');

  // 7. Compare Between state
  const [compareAspectIdx, setCompareAspectIdx] = useState(0);
  const [compareAnswers, setCompareAnswers] = useState<Record<string, { left: string; right: string }>>({});

  // 8. Match state
  const [activeLeftId, setActiveLeftId] = useState<string | null>(null);
  const [matchMap, setMatchMap] = useState<Record<string, string>>({});

  // 9. Diagram Labeling state
  const [selectedHotspot, setSelectedHotspot] = useState<string | null>(null);
  const [diagramLabels, setDiagramLabels] = useState<Record<string, string>>({});

  // 10. Multi-step Problem state
  const [activeStepId, setActiveStepId] = useState<string>(item.problemSteps?.[0]?.stepId ?? '');
  const [stepAnswers, setStepAnswers] = useState<Record<string, { value: string; unit?: string }>>({});

  useEffect(() => {
    setMcqSelected(null);
    setCrossedOut([]);
    setTextVal('');
    setShowKeypad(false);
    setTfTruth(null);
    setTfWrongIdx(undefined);
    setTfCorrection('');
    setReasonText('');
    setSelectedClauses([]);
    setChosenDir(null);
    setConsequenceText('');
    setCompareAspectIdx(0);
    setCompareAnswers({});
    setActiveLeftId(null);
    setMatchMap({});
    setSelectedHotspot(item.diagramHotspots?.[0]?.id ?? null);
    setDiagramLabels({});
    setActiveStepId(item.problemSteps?.[0]?.stepId ?? '');
    setStepAnswers({});
  }, [item.itemId]);

  useEffect(() => {
    const evaluateNow = (): WidgetSubmission => {
      if (item.format === 'mcq') {
        const ch = item.choices?.find((c) => c.id === mcqSelected);
        if (!ch) {
          return {
            grade: { correct: false, partialCredit: 0, errorCode: 'INCOMPLETE', feedbackAr: 'اختاري إجابة الأول.' },
            rawSummary: '',
          };
        }
        return {
          grade: {
            correct: ch.isCorrect,
            partialCredit: ch.isCorrect ? 1 : 0,
            errorCode: ch.isCorrect ? undefined : ch.errorCode ?? 'CONCEPT',
            feedbackAr: ch.isCorrect
              ? 'برافو عليكِ يا سندريلا! اختيار دقيق.'
              : ch.misconceptionAr ?? 'قربتي! راجعي الفكرة العلمية تاني.',
          },
          rawSummary: ch.id,
        };
      }

      if (item.format === 'complete' || item.format === 'scientific_term') {
        const g = gradeTextMatch(textVal, item.acceptedAnswers ?? [], item.keypadMode === 'math');
        return { grade: g, rawSummary: textVal };
      }

      if (item.format === 'tf_correct') {
        if (tfTruth === null) {
          return {
            grade: {
              correct: false,
              partialCredit: 0,
              errorCode: 'INCOMPLETE',
              feedbackAr: 'اختاري True أو False الأول.',
            },
            rawSummary: '',
          };
        }
        const g = gradeTrueFalseCorrection(item, {
          chosenTruth: tfTruth,
          wrongTokenIdx: tfWrongIdx,
          correctionText: tfCorrection,
        });
        return { grade: g, rawSummary: `${tfTruth}:${tfWrongIdx ?? ''}:${tfCorrection}` };
      }

      if (item.format === 'give_reason') {
        const composed =
          rigor === 'SUPPORT_LEVEL' && selectedClauses.length > 0
            ? selectedClauses
                .map((id) => item.supportClauseChips?.find((c) => c.id === id)?.text ?? '')
                .join(' ')
            : reasonText;
        const g = item.rubric
          ? gradeRubric(composed, item.rubric)
          : gradeTextMatch(composed, item.acceptedAnswers ?? []);
        return { grade: g, rawSummary: composed };
      }

      if (item.format === 'what_happens') {
        if (chosenDir === null && !consequenceText.trim()) {
          return {
            grade: {
              correct: false,
              partialCredit: 0,
              errorCode: 'INCOMPLETE',
              feedbackAr: 'اختاري النتيجة الأول.',
            },
            rawSummary: '',
          };
        }
        const dirOk = chosenDir !== null && chosenDir === item.correctDirection;
        const rubricRes = item.rubric ? gradeRubric(consequenceText || chosenDir || '', item.rubric) : null;
        if (dirOk && (!rubricRes || rubricRes.partialCredit >= 0.5)) {
          return {
            grade: { correct: true, partialCredit: 1, feedbackAr: 'ممتازة! توقعتِ النتيجة والسبب صح.' },
            rawSummary: `${chosenDir} ${consequenceText}`,
          };
        }
        return {
          grade: {
            correct: false,
            partialCredit: dirOk ? 0.5 : 0,
            errorCode: dirOk ? 'INCOMPLETE' : 'CONCEPT',
            feedbackAr: dirOk
              ? 'اتجاه التغير صح، بس وضحي السبب العلمي كمان.'
              : 'ركزي في العلاقة العلمية قبل ما تختاري النتيجة.',
          },
          rawSummary: `${chosenDir ?? ''} ${consequenceText}`,
        };
      }

      if (item.format === 'compare') {
        const aspects = item.compareAspects ?? [];
        let earned = 0;
        const total = aspects.length * 2;
        for (const asp of aspects) {
          const ans = compareAnswers[asp.aspectId] ?? { left: '', right: '' };
          if (gradeTextMatch(ans.left, asp.leftAccepted).correct) earned += 1;
          if (gradeTextMatch(ans.right, asp.rightAccepted).correct) earned += 1;
        }
        const ratio = total > 0 ? earned / total : 0;
        return {
          grade: {
            correct: ratio >= 0.85,
            partialCredit: ratio,
            errorCode: ratio >= 0.85 ? undefined : ratio > 0 ? 'INCOMPLETE' : 'CONCEPT',
            feedbackAr:
              ratio >= 0.85
                ? 'مقارنة منظمة ودقيقة ١٠٠٪!'
                : `جاوبتي ${earned} من ${total} خانات صح — راجعي باقي المقارنة.`,
          },
          rawSummary: JSON.stringify(compareAnswers),
        };
      }

      if (item.format === 'match') {
        const expected = item.matchPairs ?? {};
        const keys = Object.keys(expected);
        let right = 0;
        for (const k of keys) {
          if (matchMap[k] === expected[k]) right += 1;
        }
        const ratio = keys.length > 0 ? right / keys.length : 0;
        return {
          grade: {
            correct: ratio === 1,
            partialCredit: ratio,
            errorCode: ratio === 1 ? undefined : 'CONCEPT',
            feedbackAr:
              ratio === 1
                ? 'كل التوصيلات مظبوطة تماماً!'
                : `وصّلتي ${right} من ${keys.length} صح — راجعي الباقي.`,
          },
          rawSummary: JSON.stringify(matchMap),
        };
      }

      if (item.format === 'diagram_label') {
        const hs = item.diagramHotspots ?? [];
        let right = 0;
        for (const h of hs) {
          if (gradeTextMatch(diagramLabels[h.id] ?? '', h.accepted).correct) right += 1;
        }
        const ratio = hs.length > 0 ? right / hs.length : 0;
        return {
          grade: {
            correct: ratio === 1,
            partialCredit: ratio,
            errorCode: ratio === 1 ? undefined : 'REPRESENTATION',
            feedbackAr:
              ratio === 1
                ? 'ممتازة! كل بيانات الرسم العلمي مظبوطة.'
                : `عرفتِ ${right} من ${hs.length} بيانات على الرسم — راجعي الباقي.`,
          },
          rawSummary: JSON.stringify(diagramLabels),
        };
      }

      if (item.format === 'problem') {
        return {
          grade: gradeProblemSteps(item, stepAnswers),
          rawSummary: JSON.stringify(stepAnswers),
        };
      }

      return {
        grade: { correct: false, partialCredit: 0, errorCode: 'AMBIGUOUS', feedbackAr: '' },
        rawSummary: '',
      };
    };

    const isReady = (() => {
      if (item.format === 'mcq') return mcqSelected !== null;
      if (item.format === 'complete' || item.format === 'scientific_term') return textVal.trim().length > 0;
      if (item.format === 'tf_correct') {
        if (tfTruth === null) return false;
        if (tfTruth === true) return true;
        return tfWrongIdx !== undefined && tfCorrection.trim().length > 0;
      }
      if (item.format === 'give_reason') return reasonText.trim().length > 2 || selectedClauses.length > 0;
      if (item.format === 'what_happens') return chosenDir !== null;
      if (item.format === 'compare') return Object.keys(compareAnswers).length > 0;
      if (item.format === 'match') return Object.keys(matchMap).length >= Object.keys(item.matchPairs ?? {}).length;
      if (item.format === 'diagram_label') return Object.keys(diagramLabels).length > 0;
      if (item.format === 'problem') return Object.keys(stepAnswers).length > 0;
      return false;
    })();

    onReadyChange?.(isReady, evaluateNow);
  }, [
    item,
    rigor,
    mcqSelected,
    textVal,
    tfTruth,
    tfWrongIdx,
    tfCorrection,
    reasonText,
    selectedClauses,
    chosenDir,
    consequenceText,
    compareAnswers,
    matchMap,
    diagramLabels,
    stepAnswers,
    onReadyChange,
  ]);

  const figureBanner = item.figureAsset ? (
    <VisualAnchor
      imageAsset={item.figureAsset}
      packBasePath={packBasePath}
      zoomable
      altAr={item.figureAlt || 'Scientific figure'}
    />
  ) : null;

  // 1. MCQ WIDGET
  if (item.format === 'mcq') {
    return (
      <div className="space-y-2 w-full">
        {figureBanner}
        {(item.choices ?? []).map((c, idx) => {
          const isSelected = mcqSelected === c.id;
          const isCrossed = crossedOut.includes(c.id);
          return (
            <div key={c.id} className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={disabled}
                onClick={() => {
                  playTapSfx();
                  setMcqSelected(c.id);
                }}
                data-guide={idx === 0 ? 'اضغطي على الاختيار الصحيح ثم أكّدي من تحت' : undefined}
                className={`flex-1 min-h-[52px] px-3.5 py-2.5 rounded-2xl border text-start flex items-center gap-3 tap-tactile ${
                  isSelected
                    ? 'bg-[var(--brand-primary-soft)] border-[var(--brand-primary)] text-[var(--ink-primary)] font-bold'
                    : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--ink-primary)]'
                } ${isCrossed ? 'opacity-45 line-through' : ''}`}
              >
                <span
                  className={`w-7 h-7 rounded-xl shrink-0 flex items-center justify-center text-xs font-bold tabular-nums ${
                    isSelected
                      ? 'bg-[var(--brand-primary)] text-white'
                      : 'bg-[var(--bg-subtle)] text-[var(--ink-secondary)]'
                  }`}
                >
                  {String.fromCharCode(65 + idx)}
                </span>
                <span className="text-sm leading-snug">
                  <RichText spans={c.label} onTermTap={onTermTap} />
                </span>
              </button>
              {rigor === 'SUPPORT_LEVEL' && (
                <button
                  type="button"
                  disabled={disabled}
                  aria-label="Eliminate option"
                  onClick={() => {
                    playTapSfx();
                    setCrossedOut((prev) =>
                      prev.includes(c.id) ? prev.filter((x) => x !== c.id) : [...prev, c.id]
                    );
                  }}
                  className="min-w-[42px] min-h-[52px] rounded-2xl bg-[var(--bg-subtle)] text-[var(--ink-secondary)] flex items-center justify-center border border-[var(--border-hairline)]"
                >
                  <Slash className="w-4 h-4" />
                </button>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  // 2 & 3. COMPLETE & SCIENTIFIC TERM WIDGETS
  if (item.format === 'complete' || item.format === 'scientific_term') {
    const isMath = item.keypadMode === 'math';
    return (
      <div className="space-y-2.5 w-full">
        {figureBanner}
        <div
          onClick={() => {
            playTapSfx();
            setShowKeypad(true);
          }}
          className="w-full min-h-[52px] px-4 py-2.5 rounded-2xl bg-[var(--bg-surface)] border-2 border-[var(--brand-primary)]/45 flex items-center justify-between gap-2 cursor-text"
        >
          <input
            type="text"
            dir="ltr"
            inputMode="none"
            autoComplete="off"
            spellCheck={false}
            readOnly={showKeypad}
            disabled={disabled}
            value={textVal}
            onChange={(e) => setTextVal(e.target.value)}
            onFocus={() => {
              setShowKeypad(true);
              safeCommitGate.acquireLock('INPUT_FOCUSED');
              audioArbitrator.setTypingActive(true);
            }}
            onBlur={() => {
              safeCommitGate.releaseLock('INPUT_FOCUSED');
              audioArbitrator.setTypingActive(false);
            }}
            placeholder={
              item.format === 'scientific_term'
                ? 'Write or speak the exact English term...'
                : 'Type or speak answer...'
            }
            data-guide="اضغطي هنا لكتابة المصطلح العلمي بالإنجليزي أو اضغطي Speak لقوله بصوتك"
            className="w-full bg-transparent outline-none text-base font-bold text-[var(--brand-primary)] tabular-nums"
          />
          {!disabled && (
            <VoiceInputButton
              compact
              language="en"
              stripTrailingPunct
              onTranscript={(spoken) => setTextVal(spoken)}
            />
          )}
          {textVal && !disabled && (
            <button
              type="button"
              dir="ltr"
              onClick={(e) => {
                e.stopPropagation();
                playTapSfx();
                setTextVal('');
              }}
              className="text-xs font-bold text-[var(--ink-secondary)] shrink-0 px-2"
            >
              Clear
            </button>
          )}
        </div>

        {rigor === 'SUPPORT_LEVEL' && item.syllableTiles && item.syllableTiles.length > 0 && (
          <div dir="ltr" className="flex flex-wrap gap-1.5 justify-center">
            {item.syllableTiles.map((tile, i) => (
              <button
                key={`${tile}-${i}`}
                type="button"
                disabled={disabled}
                onClick={() => {
                  playTapSfx();
                  setTextVal((v) => `${v}${tile}`);
                }}
                className="min-h-[40px] px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-sm font-bold text-[var(--ink-primary)] tap-tactile"
              >
                {tile}
              </button>
            ))}
          </div>
        )}

        {rigor === 'SUPPORT_LEVEL' && item.supportBank && item.supportBank.length > 0 && (
          <div dir="ltr" className="flex flex-wrap gap-1.5 justify-center">
            {item.supportBank.map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={disabled}
                onClick={() => {
                  playTapSfx();
                  setTextVal(chip);
                }}
                className={`min-h-[42px] px-3.5 rounded-xl border text-sm font-bold tap-tactile ${
                  textVal === chip
                    ? 'bg-[var(--brand-primary)] text-white border-transparent'
                    : 'bg-[var(--bg-surface)] text-[var(--ink-primary)] border-[var(--border-hairline)]'
                }`}
              >
                {chip}
              </button>
            ))}
          </div>
        )}

        {(isExam || showKeypad) && !disabled && (
          isMath ? (
            <MathUnitKeypad
              onInsert={(tok) => setTextVal((v) => v + tok)}
              onBackspace={() => setTextVal((v) => v.slice(0, -1))}
              onClear={() => setTextVal('')}
            />
          ) : (
            <TermKeyboard
              onChar={(ch) => setTextVal((v) => v + ch)}
              onBackspace={() => setTextVal((v) => v.slice(0, -1))}
              onSpace={() => setTextVal((v) => v + ' ')}
            />
          )
        )}
      </div>
    );
  }

  // 4. TRUE / FALSE + CORRECTION WIDGET
  if (item.format === 'tf_correct') {
    const tokens = item.tfStatementTokens ?? [];
    return (
      <div className="space-y-3 w-full" dir="ltr">
        {figureBanner}
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              playTapSfx();
              setTfTruth(true);
              setTfWrongIdx(undefined);
              setTfCorrection('');
            }}
            data-guide="اختاري True لو الجملة سليمة أو False عشان تصوّبي الكلمة الغلط"
            className={`min-h-[52px] rounded-2xl border font-bold text-sm sm:text-base tap-tactile ${
              tfTruth === true
                ? 'bg-[var(--state-mastery)] text-white border-transparent'
                : 'bg-[var(--bg-surface)] text-[var(--ink-primary)] border-[var(--border-hairline)]'
            }`}
          >
            True ✓
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              playTapSfx();
              setTfTruth(false);
            }}
            className={`min-h-[52px] rounded-2xl border font-bold text-sm sm:text-base tap-tactile ${
              tfTruth === false
                ? 'bg-[var(--state-retry)] text-white border-transparent'
                : 'bg-[var(--bg-surface)] text-[var(--ink-primary)] border-[var(--border-hairline)]'
            }`}
          >
            False ✗ (Correct)
          </button>
        </div>

        {tfTruth === false && (
          <div className="surface-card p-3 space-y-2.5">
            <p className="text-xs font-bold text-[var(--ink-secondary)]">
              1) Tap the wrong word in the statement:
            </p>
            <div dir="ltr" className="flex flex-wrap gap-1.5">
              {tokens.map((tok, i) => (
                <button
                  key={`${tok}-${i}`}
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    playTapSfx();
                    setTfWrongIdx(i);
                  }}
                  className={`min-h-[38px] px-2.5 rounded-xl text-sm font-semibold border tap-tactile ${
                    tfWrongIdx === i
                      ? 'bg-[var(--state-retry)] text-white border-transparent'
                      : 'bg-[var(--bg-subtle)] text-[var(--ink-primary)] border-[var(--border-hairline)]'
                  }`}
                >
                  {tok}
                </button>
              ))}
            </div>

            {tfWrongIdx !== undefined && (
              <div className="space-y-2 pt-1">
                <p className="text-xs font-bold text-[var(--ink-secondary)]">
                  2) Write the correct word:
                </p>
                {rigor === 'SUPPORT_LEVEL' && (item.tfSupportCorrections ?? []).length > 0 ? (
                  <div dir="ltr" className="flex flex-wrap gap-1.5">
                    {(item.tfSupportCorrections ?? []).map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        disabled={disabled}
                        onClick={() => {
                          playTapSfx();
                          setTfCorrection(opt);
                        }}
                        className={`min-h-[40px] px-3 rounded-xl border text-sm font-bold ${
                          tfCorrection === opt
                            ? 'bg-[var(--brand-primary)] text-white border-transparent'
                            : 'bg-[var(--bg-surface)] text-[var(--ink-primary)] border-[var(--border-hairline)]'
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      dir="ltr"
                      disabled={disabled}
                      autoComplete="off"
                      value={tfCorrection}
                      onChange={(e) => setTfCorrection(e.target.value)}
                      placeholder="Type or speak the correct word..."
                      className="flex-1 min-w-0 min-h-[46px] px-3 rounded-xl bg-[var(--bg-subtle)] border border-[var(--brand-primary)]/40 text-sm font-bold text-[var(--ink-primary)]"
                    />
                    {!disabled && (
                      <VoiceInputButton
                        compact
                        language="en"
                        stripTrailingPunct
                        onTranscript={(spoken) => setTfCorrection(spoken)}
                      />
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // 5. GIVE REASON WIDGET
  if (item.format === 'give_reason') {
    return (
      <div className="space-y-2.5 w-full" dir="ltr">
        {figureBanner}
        <div className="surface-card p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-extrabold text-[var(--brand-primary)]">
              {item.reasonFramePrefix ?? 'Because ...'}
            </div>
            {!disabled && !(rigor === 'SUPPORT_LEVEL' && (item.supportClauseChips ?? []).length > 0) && (
              <VoiceInputButton
                compact
                language="en"
                onTranscript={(spoken) =>
                  setReasonText((prev) => (prev.trim() ? `${prev.trim()} ${spoken}` : spoken))
                }
              />
            )}
          </div>
          {rigor === 'SUPPORT_LEVEL' && (item.supportClauseChips ?? []).length > 0 ? (
            <div className="space-y-2">
              <div className="min-h-[44px] p-2 rounded-xl bg-[var(--bg-subtle)] text-xs font-semibold text-[var(--ink-primary)]">
                {selectedClauses.length > 0
                  ? selectedClauses
                      .map((id) => item.supportClauseChips?.find((c) => c.id === id)?.text)
                      .join(' ')
                  : 'Tap the correct scientific cause chips below...'}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(item.supportClauseChips ?? []).map((chip) => {
                  const active = selectedClauses.includes(chip.id);
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => {
                        playTapSfx();
                        setSelectedClauses((prev) =>
                          prev.includes(chip.id) ? prev.filter((x) => x !== chip.id) : [...prev, chip.id]
                        );
                      }}
                      className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-semibold text-start tap-tactile ${
                        active
                          ? 'bg-[var(--brand-primary)] text-white border-transparent'
                          : 'bg-[var(--bg-surface)] text-[var(--ink-primary)] border-[var(--border-hairline)]'
                      }`}
                    >
                      {chip.text}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <textarea
              dir="ltr"
              rows={3}
              disabled={disabled}
              value={reasonText}
              onChange={(e) => setReasonText(e.target.value)}
              onFocus={() => {
                safeCommitGate.acquireLock('INPUT_FOCUSED');
                audioArbitrator.setTypingActive(true);
              }}
              onBlur={() => {
                safeCommitGate.releaseLock('INPUT_FOCUSED');
                audioArbitrator.setTypingActive(false);
              }}
              placeholder="Write your scientific reason clearly..."
              data-guide="اكتبي السبب العلمي بجملة إنجليزية واضحة ومختصرة"
              className="w-full p-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-sm font-medium text-[var(--ink-primary)] outline-none focus:border-[var(--brand-primary)]"
            />
          )}
        </div>
      </div>
    );
  }

  // 6. WHAT HAPPENS IF WIDGET
  if (item.format === 'what_happens') {
    const dirs = item.directionOptions ?? ['Increases', 'Decreases', 'Remains constant'];
    return (
      <div className="space-y-2.5 w-full" dir="ltr">
        {figureBanner}
        <p className="text-xs font-bold text-[var(--ink-secondary)]">Choose the main outcome:</p>
        <div className="grid grid-cols-2 gap-2">
          {dirs.map((d) => (
            <button
              key={d}
              type="button"
              disabled={disabled}
              onClick={() => {
                playTapSfx();
                setChosenDir(d);
              }}
              data-guide="اختاري النتيجة العلمية الصحيحة"
              className={`min-h-[48px] px-3 rounded-2xl border text-sm font-bold tap-tactile ${
                chosenDir === d
                  ? 'bg-[var(--brand-primary)] text-white border-transparent'
                  : 'bg-[var(--bg-surface)] text-[var(--ink-primary)] border-[var(--border-hairline)]'
              }`}
            >
              {d}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            dir="ltr"
            disabled={disabled}
            value={consequenceText}
            onChange={(e) => setConsequenceText(e.target.value)}
            placeholder="Write or speak brief explanation..."
            className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-sm text-[var(--ink-primary)]"
          />
          {!disabled && (
            <VoiceInputButton
              compact
              language="en"
              onTranscript={(spoken) =>
                setConsequenceText((prev) => (prev.trim() ? `${prev.trim()} ${spoken}` : spoken))
              }
            />
          )}
        </div>
      </div>
    );
  }

  // 7. COMPARE BETWEEN WIDGET
  if (item.format === 'compare') {
    const aspects = item.compareAspects ?? [];
    const current = aspects[compareAspectIdx];
    if (!current) return null;
    const ans = compareAnswers[current.aspectId] ?? { left: '', right: '' };

    const setSide = (side: 'left' | 'right', val: string) => {
      setCompareAnswers((prev) => ({
        ...prev,
        [current.aspectId]: { ...(prev[current.aspectId] ?? { left: '', right: '' }), [side]: val },
      }));
    };

    return (
      <div className="surface-card p-3 space-y-2.5 w-full" dir="ltr">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={compareAspectIdx === 0}
            aria-label="Previous aspect"
            onClick={() => {
              playTapSfx();
              setCompareAspectIdx((i) => Math.max(0, i - 1));
            }}
            className="min-w-[40px] min-h-[40px] rounded-xl bg-[var(--bg-subtle)] flex items-center justify-center disabled:opacity-35"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <div className="text-center">
            <div className="text-xs text-[var(--ink-secondary)] tabular-nums">
              Point of Comparison {compareAspectIdx + 1} of {aspects.length}
            </div>
            <div className="text-sm font-extrabold text-[var(--brand-primary)]">
              {current.aspectLabel}
            </div>
          </div>
          <button
            type="button"
            disabled={compareAspectIdx >= aspects.length - 1}
            aria-label="Next aspect"
            onClick={() => {
              playTapSfx();
              setCompareAspectIdx((i) => Math.min(aspects.length - 1, i + 1));
            }}
            className="min-w-[40px] min-h-[40px] rounded-xl bg-[var(--bg-subtle)] flex items-center justify-center disabled:opacity-35"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1.5">
            <div className="text-xs font-bold text-center text-[var(--ink-primary)]">
              {item.compareLeftTitle}
            </div>
            {rigor === 'SUPPORT_LEVEL' ? (
              <div className="flex flex-col gap-1">
                {current.supportChips.map((chip) => (
                  <button
                    key={`l-${chip}`}
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      playTapSfx();
                      setSide('left', chip);
                    }}
                    className={`min-h-[38px] px-2 rounded-xl border text-xs font-semibold ${
                      ans.left === chip
                        ? 'bg-[var(--brand-primary)] text-white border-transparent'
                        : 'bg-[var(--bg-subtle)] text-[var(--ink-primary)] border-[var(--border-hairline)]'
                    }`}
                  >
                    {chip}
                  </button>
                ))}
              </div>
            ) : (
              <div className="space-y-1">
                <input
                  type="text"
                  dir="ltr"
                  disabled={disabled}
                  value={ans.left}
                  onChange={(e) => setSide('left', e.target.value)}
                  placeholder="Write or speak..."
                  className="w-full min-h-[44px] px-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-xs font-bold"
                />
                {!disabled && (
                  <div className="flex justify-end">
                    <VoiceInputButton
                      compact
                      language="en"
                      stripTrailingPunct
                      onTranscript={(spoken) => setSide('left', spoken)}
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-bold text-center text-[var(--ink-primary)]">
              {item.compareRightTitle}
            </div>
            {rigor === 'SUPPORT_LEVEL' ? (
              <div className="flex flex-col gap-1">
                {current.supportChips.map((chip) => (
                  <button
                    key={`r-${chip}`}
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      playTapSfx();
                      setSide('right', chip);
                    }}
                    className={`min-h-[38px] px-2 rounded-xl border text-xs font-semibold ${
                      ans.right === chip
                        ? 'bg-[var(--brand-rose)] text-white border-transparent'
                        : 'bg-[var(--bg-subtle)] text-[var(--ink-primary)] border-[var(--border-hairline)]'
                    }`}
                  >
                    {chip}
                  </button>
                ))}
              </div>
            ) : (
              <div className="space-y-1">
                <input
                  type="text"
                  dir="ltr"
                  disabled={disabled}
                  value={ans.right}
                  onChange={(e) => setSide('right', e.target.value)}
                  placeholder="Write or speak..."
                  className="w-full min-h-[44px] px-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-xs font-bold"
                />
                {!disabled && (
                  <div className="flex justify-end">
                    <VoiceInputButton
                      compact
                      language="en"
                      stripTrailingPunct
                      onTranscript={(spoken) => setSide('right', spoken)}
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // 8. MATCH WIDGET
  if (item.format === 'match') {
    const leftList = item.matchLeft ?? [];
    const rightList = item.matchRight ?? [];
    const pairIndexOfRight = (rightId: string): number => {
      const idx = leftList.findIndex((l) => matchMap[l.id] === rightId);
      return idx >= 0 ? idx + 1 : 0;
    };

    return (
      <div className="space-y-2 w-full" dir="ltr">
        <div className="flex items-center justify-between text-xs text-[var(--ink-secondary)]">
          <span>Tap an item in (A), then its match in (B)</span>
          {Object.keys(matchMap).length > 0 && !disabled && (
            <button
              type="button"
              onClick={() => {
                playTapSfx();
                setMatchMap({});
                setActiveLeftId(null);
              }}
              className="flex items-center gap-1 text-[var(--brand-rose)] font-bold"
            >
              <Undo2 className="w-3.5 h-3.5" /> Reset Pairs
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1.5">
            {leftList.map((l, idx) => {
              const paired = Boolean(matchMap[l.id]);
              const isAct = activeLeftId === l.id;
              return (
                <button
                  key={l.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    playTapSfx();
                    setActiveLeftId(l.id);
                  }}
                  className={`w-full min-h-[48px] px-2.5 py-2 rounded-2xl border text-xs font-bold text-start flex items-center gap-2 tap-tactile ${
                    isAct
                      ? 'bg-[var(--brand-primary)] text-white border-transparent'
                      : paired
                        ? 'bg-[var(--state-mastery-soft)] border-[var(--state-mastery)] text-[var(--ink-primary)]'
                        : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--ink-primary)]'
                  }`}
                >
                  <span className="w-5 h-5 rounded-md bg-black/10 flex items-center justify-center shrink-0 tabular-nums">
                    {idx + 1}
                  </span>
                  <span className="min-w-0 truncate">
                    <RichText spans={l.label} onTermTap={onTermTap} />
                  </span>
                </button>
              );
            })}
          </div>

          <div className="space-y-1.5">
            {rightList.map((r) => {
              const linkedNum = pairIndexOfRight(r.id);
              return (
                <button
                  key={r.id}
                  type="button"
                  disabled={disabled || !activeLeftId}
                  onClick={() => {
                    if (!activeLeftId) return;
                    playTapSfx();
                    setMatchMap((prev) => ({ ...prev, [activeLeftId]: r.id }));
                    setActiveLeftId(null);
                  }}
                  className={`w-full min-h-[48px] px-2.5 py-2 rounded-2xl border text-xs font-semibold text-start flex items-center justify-between gap-1.5 tap-tactile ${
                    linkedNum > 0
                      ? 'bg-[var(--state-mastery-soft)] border-[var(--state-mastery)] text-[var(--ink-primary)]'
                      : activeLeftId
                        ? 'bg-[var(--bg-surface)] border-[var(--brand-primary)]/45 text-[var(--ink-primary)]'
                        : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--ink-secondary)]'
                  }`}
                >
                  <span className="min-w-0 leading-snug">
                    <RichText spans={r.label} onTermTap={onTermTap} />
                  </span>
                  {linkedNum > 0 && (
                    <span className="w-5 h-5 rounded-md bg-[var(--state-mastery)] text-white text-[11px] font-bold flex items-center justify-center shrink-0 tabular-nums">
                      {linkedNum}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // 9. DIAGRAM LABELING WIDGET (Supports Real Scientific SVG imageAsset + interactive hotspots OR LabeledDiagram fallback)
  if (item.format === 'diagram_label') {
    const hsList = item.diagramHotspots ?? [];
    const activeHs = hsList.find((h) => h.id === selectedHotspot) ?? hsList[0];

    return (
      <div className="space-y-2 w-full" dir="ltr">
        {item.diagramVisual && (
          <VisualAnchor
            primitive={item.diagramVisual.imageAsset ? undefined : 'LabeledDiagram'}
            params={item.diagramVisual.params}
            imageAsset={item.diagramVisual.imageAsset}
            packBasePath={packBasePath}
            zoomable={item.diagramVisual.zoomable ?? true}
            overlayHotspots={item.diagramVisual.hotspots}
            altAr={item.diagramVisual.altAr}
            selectedHotspotId={activeHs?.id}
            labeledMap={diagramLabels}
            onHotspotSelect={(id) => setSelectedHotspot(id)}
          />
        )}

        <div className="flex flex-wrap items-center justify-center gap-1.5">
          {hsList.map((h) => {
            const val = diagramLabels[h.id];
            const isSel = activeHs?.id === h.id;
            return (
              <button
                key={h.id}
                type="button"
                onClick={() => {
                  playTapSfx();
                  setSelectedHotspot(h.id);
                }}
                className={`min-h-[40px] px-3 rounded-xl border text-xs font-bold tabular-nums tap-tactile ${
                  isSel
                    ? 'bg-[var(--brand-rose)] text-white border-transparent'
                    : val
                      ? 'bg-[var(--state-mastery-soft)] border-[var(--state-mastery)] text-[var(--ink-primary)]'
                      : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--ink-primary)]'
                }`}
              >
                ({h.labelNum}) {val ? `✓ ${val}` : '?'}
              </button>
            );
          })}
        </div>

        {activeHs && (
          <div className="surface-card p-2.5 space-y-2">
            <div className="text-xs font-bold text-[var(--ink-secondary)]">
              Label for part ({activeHs.labelNum}):
            </div>
            {rigor === 'SUPPORT_LEVEL' ? (
              <div className="flex flex-wrap gap-1.5">
                {activeHs.supportOptions.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      playTapSfx();
                      setDiagramLabels((prev) => ({ ...prev, [activeHs.id]: opt }));
                    }}
                    className={`min-h-[40px] px-3 rounded-xl border text-xs font-bold tap-tactile ${
                      diagramLabels[activeHs.id] === opt
                        ? 'bg-[var(--brand-primary)] text-white border-transparent'
                        : 'bg-[var(--bg-subtle)] text-[var(--ink-primary)] border-[var(--border-hairline)]'
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            ) : (
              <input
                type="text"
                dir="ltr"
                disabled={disabled}
                autoComplete="off"
                value={diagramLabels[activeHs.id] ?? ''}
                onChange={(e) =>
                  setDiagramLabels((prev) => ({ ...prev, [activeHs.id]: e.target.value }))
                }
                placeholder={`Type label for part #${activeHs.labelNum}...`}
                className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--bg-subtle)] border border-[var(--brand-primary)]/40 text-sm font-bold"
              />
            )}
          </div>
        )}
      </div>
    );
  }

  // 10. MULTI-STEP SCIENCE PROBLEMS WIDGET
  if (item.format === 'problem') {
    const steps = item.problemSteps ?? [];
    const currentStep = steps.find((s) => s.stepId === activeStepId) ?? steps[0];
    const currentAns = currentStep ? (stepAnswers[currentStep.stepId] ?? { value: '', unit: '' }) : { value: '', unit: '' };

    const updateCurrent = (patch: Partial<{ value: string; unit?: string }>) => {
      if (!currentStep) return;
      setStepAnswers((prev) => ({
        ...prev,
        [currentStep.stepId]: { ...(prev[currentStep.stepId] ?? { value: '' }), ...patch },
      }));
    };

    return (
      <div className="space-y-2 w-full" dir="ltr">
        {figureBanner}
        <div className="flex items-center gap-1.5">
          {steps.map((st, idx) => {
            const filled = Boolean(stepAnswers[st.stepId]?.value);
            const active = currentStep?.stepId === st.stepId;
            return (
              <button
                key={st.stepId}
                type="button"
                onClick={() => {
                  playTapSfx();
                  setActiveStepId(st.stepId);
                }}
                className={`flex-1 min-h-[42px] px-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1 tap-tactile ${
                  active
                    ? 'bg-[var(--brand-primary)] text-white border-transparent'
                    : filled
                      ? 'bg-[var(--state-mastery-soft)] border-[var(--state-mastery)] text-[var(--ink-primary)]'
                      : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--ink-secondary)]'
                }`}
              >
                <span className="truncate">{idx + 1}. {st.labelEn}</span>
                {filled && <Check className="w-3.5 h-3.5 shrink-0" />}
              </button>
            );
          })}
        </div>

        {currentStep && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-[var(--bg-surface)] border-2 border-[var(--brand-primary)]/40">
              <span className="text-xs font-bold text-[var(--ink-secondary)] shrink-0">
                {currentStep.labelEn}:
              </span>
              <input
                type="text"
                dir="ltr"
                inputMode="none"
                disabled={disabled}
                value={currentAns.value}
                onChange={(e) => updateCurrent({ value: e.target.value })}
                placeholder={currentStep.expectedExpr.includes('-') || currentStep.expectedExpr.includes('/') ? 'Formula or number' : '0'}
                className="flex-1 bg-transparent text-end font-bold text-base text-[var(--brand-primary)] tabular-nums outline-none"
              />
              {currentStep.unit && (
                <span dir="ltr" className="text-xs font-bold px-2 py-0.5 rounded-lg bg-[var(--bg-subtle)] text-[var(--ink-primary)]">
                  {currentAns.unit || 'Unit?'}
                </span>
              )}
            </div>

            {rigor === 'SUPPORT_LEVEL' && (
              <p dir="rtl" className="text-[11px] text-[var(--ink-secondary)] px-1">{currentStep.hintAr}</p>
            )}

            {!disabled && (
              currentStep.stepId === 'rule' ? (
                <div dir="ltr" className="flex flex-wrap gap-1.5 justify-center">
                  {['A - Z', 'A - N', 'Z + N', '2n^2', 'M / V', 'D × V', 'M / D', 'm × g', 'W / g'].map((formula) => (
                    <button
                      key={formula}
                      type="button"
                      onClick={() => {
                        playTapSfx();
                        updateCurrent({ value: formula });
                      }}
                      className={`min-h-[40px] px-3.5 rounded-xl border text-xs font-bold tap-tactile ${
                        currentAns.value === formula
                          ? 'bg-[var(--brand-primary)] text-white border-transparent'
                          : 'bg-[var(--bg-surface)] text-[var(--ink-primary)] border-[var(--border-hairline)]'
                      }`}
                    >
                      {formula}
                    </button>
                  ))}
                </div>
              ) : (
                <MathUnitKeypad
                  onInsert={(tok) => updateCurrent({ value: currentAns.value + tok })}
                  onBackspace={() => updateCurrent({ value: currentAns.value.slice(0, -1) })}
                  onClear={() => updateCurrent({ value: '' })}
                  onSelectUnit={currentStep.unit ? (u) => updateCurrent({ unit: u }) : undefined}
                  selectedUnit={currentAns.unit}
                />
              )
            )}
          </div>
        )}
      </div>
    );
  }

  return null;
};
