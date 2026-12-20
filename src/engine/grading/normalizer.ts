import type { ErrorCode, PracticeItem, RubricRule } from '../types';

/**
 * Mandatory Arabic & English Normalizers + Deterministic Tier-0 Grader (LAW 14)
 */

const ARABIC_DIACRITICS = /[\u064B-\u065F\u0670\u0640]/g;
const ARABIC_INDIC_MAP: Record<string, string> = {
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
  '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
};

export function normalizeArabic(input: string): string {
  let s = input
    .replace(ARABIC_DIACRITICS, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[٠-٩]/g, (d) => ARABIC_INDIC_MAP[d] ?? d)
    .replace(/[^\u0600-\u06FF0-9a-zA-Z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Light prefix/suffix stemming for rubric matching
  s = s
    .split(' ')
    .map((w) => {
      let stem = w;
      if (stem.length > 4 && (stem.startsWith('وال') || stem.startsWith('بال') || stem.startsWith('فال'))) {
        stem = stem.slice(3);
      } else if (stem.length > 3 && stem.startsWith('ال')) {
        stem = stem.slice(2);
      }
      if (stem.length > 4 && (stem.endsWith('ات') || stem.endsWith('ون') || stem.endsWith('ين'))) {
        stem = stem.slice(0, -2);
      }
      return stem;
    })
    .join(' ');
  return s;
}

export function normalizeEnglish(input: string): string {
  return input
    .toLowerCase()
    .replace(/[٠-٩]/g, (d) => ARABIC_INDIC_MAP[d] ?? d)
    .replace(/['"`.,!?;:()\[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .map((w) => {
      if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
      if (w.length > 4 && w.endsWith('es') && !w.endsWith('ses')) return w.slice(0, -2);
      if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') && !w.endsWith('us')) return w.slice(0, -1);
      return w;
    })
    .join(' ');
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  const prev = new Array(b.length + 1);
  const curr = new Array(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

/**
 * Deterministic safe Math AST evaluator (supports fractions like 1/2, +, -, *, /, ^, decimals)
 * Zero eval() / Function() — pure recursive descent parser for CSP compliance!
 */
export function evaluateSafeMathExpr(raw: string): number | null {
  const cleaned = raw
    .replace(/[٠-٩]/g, (d) => ARABIC_INDIC_MAP[d] ?? d)
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/\s+/g, '');

  if (!cleaned || !/^[0-9+\-*/().^]+$/.test(cleaned)) {
    return null;
  }

  let pos = 0;
  function peek() { return cleaned[pos]; }
  function consume() { return cleaned[pos++]; }

  function parseExpr(): number {
    let left = parseTerm();
    while (peek() === '+' || peek() === '-') {
      const op = consume();
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number {
    let left = parsePower();
    while (peek() === '*' || peek() === '/') {
      const op = consume();
      const right = parsePower();
      if (op === '/' && right === 0) return NaN;
      left = op === '*' ? left * right : left / right;
    }
    return left;
  }

  function parsePower(): number {
    let base = parseUnary();
    if (peek() === '^') {
      consume();
      const exp = parsePower();
      base = Math.pow(base, exp);
    }
    return base;
  }

  function parseUnary(): number {
    if (peek() === '-') {
      consume();
      return -parseUnary();
    }
    if (peek() === '+') {
      consume();
      return parseUnary();
    }
    return parsePrimary();
  }

  function parsePrimary(): number {
    if (peek() === '(') {
      consume();
      const val = parseExpr();
      if (peek() !== ')') return NaN;
      consume();
      return val;
    }
    const start = pos;
    while (pos < cleaned.length && /[0-9.]/.test(cleaned[pos])) pos++;
    if (start === pos) return NaN;
    return Number(cleaned.slice(start, pos));
  }

  const result = parseExpr();
  if (pos !== cleaned.length || !Number.isFinite(result)) return null;
  return result;
}

export interface GradeResult {
  correct: boolean;
  partialCredit: number; // 0..1
  errorCode?: ErrorCode;
  spellingAlert?: boolean;
  unitMissing?: boolean;
  feedbackAr: string;
}

export function gradeTextMatch(
  userInput: string,
  accepted: string[],
  isMath = false
): GradeResult {
  const trimmed = userInput.trim();
  if (!trimmed) {
    return {
      correct: false,
      partialCredit: 0,
      errorCode: 'INCOMPLETE',
      feedbackAr: 'لسه مكتبتيش الإجابة يا سندريلا، جربي تكتبيها أو اختاري "مش عارفة".',
    };
  }

  if (isMath) {
    const userVal = evaluateSafeMathExpr(trimmed);
    for (const ans of accepted) {
      const targetVal = evaluateSafeMathExpr(ans);
      if (userVal !== null && targetVal !== null && Math.abs(userVal - targetVal) <= 0.01) {
        return { correct: true, partialCredit: 1, feedbackAr: 'ممتازة! الحساب مظبوط ١٠٠٪.' };
      }
    }
  }

  const normEn = normalizeEnglish(trimmed);
  const normAr = normalizeArabic(trimmed);

  for (const ans of accepted) {
    const targetEn = normalizeEnglish(ans);
    const targetAr = normalizeArabic(ans);
    if ((normEn && normEn === targetEn) || (normAr && normAr === targetAr)) {
      return { correct: true, partialCredit: 1, feedbackAr: 'برافو عليكِ! إجابة دقيقة ومظبوطة.' };
    }
  }

  // Levenshtein <= 1 on 7+ char English terms => TERM spelling partial
  for (const ans of accepted) {
    const targetEn = normalizeEnglish(ans);
    if (targetEn.length >= 7 && levenshtein(normEn, targetEn) <= 1) {
      return {
        correct: true,
        partialCredit: 0.9,
        spellingAlert: true,
        errorCode: 'TERM',
        feedbackAr: `إجابتك صح! بس خلي بالك من الـ spelling المظبوط: ${ans}`,
      };
    }
  }

  return {
    correct: false,
    partialCredit: 0,
    errorCode: isMath ? 'CALC' : 'TERM',
    feedbackAr: 'قربتي جداً! راجعي المصطلح أو الخطوة تاني.',
  };
}

export function gradeRubric(userInput: string, rubric: RubricRule): GradeResult {
  const normEn = normalizeEnglish(userInput);
  const normAr = normalizeArabic(userInput);
  const combined = `${normEn} ${normAr}`.trim();

  if (combined.length < 3) {
    return {
      correct: false,
      partialCredit: 0,
      errorCode: 'INCOMPLETE',
      feedbackAr: 'اكتبي الفكرة الأساسية في جملة قصيرة وواضحة.',
    };
  }

  let earnedWeight = 0;
  let totalWeight = 0;
  let contradicted = false;
  const missingLabels: string[] = [];

  for (const grp of rubric.requiredGroups) {
    const w = grp.weight ?? 1;
    totalWeight += w;

    const hasContradiction = (grp.not ?? []).some((bad) => {
      const bEn = normalizeEnglish(bad);
      const bAr = normalizeArabic(bad);
      return (bEn && normEn.includes(bEn)) || (bAr && normAr.includes(bAr));
    });
    if (hasContradiction) {
      contradicted = true;
      missingLabels.push(grp.labelAr);
      continue;
    }

    const matched = grp.any.some((tok) => {
      const tEn = normalizeEnglish(tok);
      const tAr = normalizeArabic(tok);
      return (tEn && normEn.includes(tEn)) || (tAr && normAr.includes(tAr));
    });
    if (matched) {
      earnedWeight += w;
    } else {
      missingLabels.push(grp.labelAr);
    }
  }

  const ratio = totalWeight > 0 ? earnedWeight / totalWeight : 0;
  if (ratio >= 0.85 && !contradicted) {
    return {
      correct: true,
      partialCredit: 1,
      feedbackAr: 'رائعة! فكرتك العلمية كاملة ومظبوطة زي نموذج الوزارة.',
    };
  }
  if (ratio > 0 && !contradicted) {
    return {
      correct: false,
      partialCredit: ratio,
      errorCode: 'INCOMPLETE',
      feedbackAr: `جزء من كلامك صح! بس لسه ناقص تذكري: ${missingLabels[0]}`,
    };
  }
  return {
    correct: false,
    partialCredit: 0,
    errorCode: 'CONCEPT',
    feedbackAr: 'النقطة دي لسه محتاجة تظبيط — خلينا نشوف الفكرة العلمية سوا.',
  };
}

export function gradeTrueFalseCorrection(
  item: PracticeItem,
  answer: { chosenTruth: boolean; wrongTokenIdx?: number; correctionText?: string }
): GradeResult {
  const truthRight = answer.chosenTruth === Boolean(item.tfIsTrue);
  if (item.tfIsTrue) {
    return truthRight
      ? { correct: true, partialCredit: 1, feedbackAr: 'صح يا سندريلا! الجملة علمياً سليمة.' }
      : { correct: false, partialCredit: 0, errorCode: 'CONCEPT', feedbackAr: 'الجملة دي فعلاً صحيحة، راجعي القاعدة العلمية.' };
  }

  if (!truthRight) {
    return {
      correct: false,
      partialCredit: 0,
      errorCode: 'CONCEPT',
      feedbackAr: 'في كلمة هنا محتاجة تتصحح، ركزي في الجملة تاني.',
    };
  }

  // 3-part MOE partial credit: Truth (0.34) + Wrong word (0.33) + Correction (0.33)
  let credit = 0.34;
  const wordRight = answer.wrongTokenIdx === item.tfWrongTokenIndex;
  if (wordRight) credit += 0.33;

  const corrRes = gradeTextMatch(answer.correctionText ?? '', item.tfAcceptedCorrections ?? []);
  if (corrRes.correct) credit += 0.33;

  if (wordRight && corrRes.correct) {
    return { correct: true, partialCredit: 1, feedbackAr: 'ممتازة! حددتي الكلمة الغلط وصححتيها بدقة.' };
  }
  if (!wordRight) {
    return {
      correct: false,
      partialCredit: credit,
      errorCode: 'LANG_READ',
      feedbackAr: 'عرفتي إنها خطأ برافو، بس اختاري الكلمة المحددة اللي محتاجة تتعدل.',
    };
  }
  return {
    correct: false,
    partialCredit: credit,
    errorCode: corrRes.errorCode ?? 'TERM',
    feedbackAr: 'حددتي الكلمة صح! بس الكلمة البديلة محتاجة مراجعة.',
  };
}

export function gradeProblemSteps(
  item: PracticeItem,
  answers: Record<string, { value: string; unit?: string }>
): GradeResult {
  const steps = item.problemSteps ?? [];
  if (steps.length === 0) {
    return { correct: false, partialCredit: 0, errorCode: 'AMBIGUOUS', feedbackAr: 'لا توجد خطوات مسألة.' };
  }

  let earned = 0;
  let missingUnit = false;
  let calcErr = false;
  let procErr = false;

  for (const step of steps) {
    const a = answers[step.stepId] ?? { value: '', unit: '' };
    const valStr = a.value.trim();
    if (!valStr) {
      procErr = true;
      continue;
    }

    let stepNumOk = false;
    if (typeof step.numericAnswer === 'number') {
      const parsed = evaluateSafeMathExpr(valStr);
      const tol = step.tolerance ?? 0.05;
      if (parsed !== null && Math.abs(parsed - step.numericAnswer) <= tol) {
        stepNumOk = true;
      } else {
        calcErr = true;
      }
    } else {
      const m = gradeTextMatch(valStr, [step.expectedExpr], false);
      if (m.correct) stepNumOk = true;
      else procErr = true;
    }

    if (stepNumOk) {
      if (step.unit) {
        const uNorm = normalizeEnglish(a.unit ?? '');
        const targetU = normalizeEnglish(step.unit);
        if (uNorm === targetU || valStr.toLowerCase().includes(step.unit.toLowerCase())) {
          earned += 1;
        } else {
          earned += 0.75;
          missingUnit = true;
        }
      } else {
        earned += 1;
      }
    }
  }

  const ratio = earned / steps.length;
  if (ratio >= 0.99 && !missingUnit) {
    return { correct: true, partialCredit: 1, feedbackAr: 'عبقرية! القانون والتعويض والناتج بالوحدة كلهم صح.' };
  }
  if (missingUnit && !calcErr && !procErr) {
    return {
      correct: false,
      partialCredit: ratio,
      unitMissing: true,
      errorCode: 'PROC',
      feedbackAr: 'الناتج الرقمي صح ١٠٠٪! بس في امتحان العلوم لازم نكتب وحدة القياس عشان ناخد الدرجة كاملة.',
    };
  }
  return {
    correct: false,
    partialCredit: ratio,
    errorCode: procErr ? 'PROC' : 'CALC',
    feedbackAr: procErr
      ? 'خلي بالك من ترتيب خطوات القانون والتعويض.'
      : 'طريقتك ممتازة، بس راجعي الحساب الرقمي في آخر خطوة.',
  };
}
