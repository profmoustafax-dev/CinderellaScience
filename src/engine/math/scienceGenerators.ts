import type { PracticeItem } from '../types';

/**
 * LAW 07 — Code-Computed Parametric Science Problem Generators
 * Every numeric answer, substitution, electron shell distribution, periodic location,
 * isotope neutron count, density, and physical state is computed deterministically in TypeScript.
 */

interface ElementSpec {
  symbol: string;
  nameEn: string;
  nameAr: string;
  Z: number; // Atomic number (protons = electrons)
  A: number; // Mass number (protons + neutrons)
}

const PREP1_ELEMENTS: ElementSpec[] = [
  { symbol: 'H', nameEn: 'Hydrogen', nameAr: 'الهيدروجين', Z: 1, A: 1 },
  { symbol: 'He', nameEn: 'Helium', nameAr: 'الهيليوم', Z: 2, A: 4 },
  { symbol: 'Li', nameEn: 'Lithium', nameAr: 'الليثيوم', Z: 3, A: 7 },
  { symbol: 'Be', nameEn: 'Beryllium', nameAr: 'البيريليوم', Z: 4, A: 9 },
  { symbol: 'B', nameEn: 'Boron', nameAr: 'البورون', Z: 5, A: 11 },
  { symbol: 'C', nameEn: 'Carbon', nameAr: 'الكربون', Z: 6, A: 12 },
  { symbol: 'N', nameEn: 'Nitrogen', nameAr: 'النيتروجين', Z: 7, A: 14 },
  { symbol: 'O', nameEn: 'Oxygen', nameAr: 'الأكسجين', Z: 8, A: 16 },
  { symbol: 'F', nameEn: 'Fluorine', nameAr: 'الفلور', Z: 9, A: 19 },
  { symbol: 'Ne', nameEn: 'Neon', nameAr: 'النيون', Z: 10, A: 20 },
  { symbol: 'Na', nameEn: 'Sodium', nameAr: 'الصوديوم', Z: 11, A: 23 },
  { symbol: 'Mg', nameEn: 'Magnesium', nameAr: 'المغنيسيوم', Z: 12, A: 24 },
  { symbol: 'Al', nameEn: 'Aluminum', nameAr: 'الألومنيوم', Z: 13, A: 27 },
  { symbol: 'Si', nameEn: 'Silicon', nameAr: 'السيليكون', Z: 14, A: 28 },
  { symbol: 'P', nameEn: 'Phosphorus', nameAr: 'الفوسفور', Z: 15, A: 31 },
  { symbol: 'S', nameEn: 'Sulfur', nameAr: 'الكبريت', Z: 16, A: 32 },
  { symbol: 'Cl', nameEn: 'Chlorine', nameAr: 'الكلور', Z: 17, A: 35 },
  { symbol: 'Ar', nameEn: 'Argon', nameAr: 'الأرجون', Z: 18, A: 40 },
  { symbol: 'K', nameEn: 'Potassium', nameAr: 'البوتاسيوم', Z: 19, A: 39 },
  { symbol: 'Ca', nameEn: 'Calcium', nameAr: 'الكالسيوم', Z: 20, A: 40 },
];

export function computeShells(Z: number): number[] {
  if (Z <= 2) return [Z];
  if (Z <= 10) return [2, Z - 2];
  if (Z <= 18) return [2, 8, Z - 10];
  return [2, 8, 8, Z - 18]; // Prep 1 rule: outermost level never exceeds 8 electrons (for Z <= 20)
}

export function computePeriodicLocation(Z: number): {
  period: number;
  groupLabel: string;
  valency: number;
  valencyWord: string;
  elementType: 'Metal' | 'Nonmetal' | 'Noble gas' | 'Metalloid';
} {
  const shells = computeShells(Z);
  const period = shells.length;
  const outer = shells[shells.length - 1];
  const isNoble = (Z === 2) || outer === 8;
  const groupLabel = isNoble ? '0' : `${outer}A`;

  let valency = 0;
  if (isNoble) valency = 0;
  else if (outer <= 4) valency = outer;
  else valency = 8 - outer;

  const valencyNames: Record<number, string> = {
    0: 'Zero',
    1: 'Monovalent',
    2: 'Divalent',
    3: 'Trivalent',
    4: 'Tetravalent',
  };

  let elementType: 'Metal' | 'Nonmetal' | 'Noble gas' | 'Metalloid' = 'Nonmetal';
  if (isNoble) elementType = 'Noble gas';
  else if (Z === 5 || Z === 14) elementType = 'Metalloid';
  else if (Z === 1) elementType = 'Nonmetal';
  else if (outer <= 3) elementType = 'Metal';
  else elementType = 'Nonmetal';

  return {
    period,
    groupLabel,
    valency,
    valencyWord: valencyNames[valency] ?? String(valency),
    elementType,
  };
}

export function computeShellCapacity2n2(n: number): number {
  return 2 * n * n;
}

export function computePhysicalState(tempC: number, meltingC: number, boilingC: number): 'Solid' | 'Liquid' | 'Gas' {
  if (tempC < meltingC) return 'Solid';
  if (tempC < boilingC) return 'Liquid';
  return 'Gas';
}

export function computeDensity(massG: number, volumeCm3: number): { density: number; floatsInWater: boolean } {
  const density = Number((massG / volumeCm3).toFixed(2));
  return { density, floatsInWater: density < 1 };
}

function seededPick<T>(arr: T[], seed: number): T {
  const idx = Math.abs(seed) % arr.length;
  return arr[idx];
}

/**
 * Generates deterministic, code-computed Prep 1 Science Practice Items
 */
export function generateScienceProblem(generatorId: string, seed = Date.now()): PracticeItem {
  if (generatorId === 'gen.neutrons_from_AZ') {
    const candidates = PREP1_ELEMENTS.filter((e) => e.Z >= 3);
    const el = seededPick(candidates, seed);
    const neutrons = el.A - el.Z;
    return {
      itemId: `gen-neutrons-${el.symbol}-${seed % 10000}`,
      lessonId: 'u1-l1',
      kcId: 'u1.l1.atomic_mass_number',
      termKcId: 'term.mass_number',
      prereqKcId: 'found.basic_math_ops',
      format: 'problem',
      difficulty: 0.2,
      sourcePage: 7,
      generatorId,
      prompt: [
        { t: 'ar', v: 'عنصر ' },
        { t: 'en', v: `${el.nameEn} (${el.symbol})`, arGloss: el.nameAr, termKcId: 'term.element_symbol' },
        { t: 'ar', v: ' عنده ' },
        { t: 'en', v: 'Atomic number', arGloss: 'العدد الذري', termKcId: 'term.atomic_number' },
        { t: 'ar', v: ' يساوي ' },
        { t: 'num', v: String(el.Z) },
        { t: 'ar', v: ' و ' },
        { t: 'en', v: 'Mass number', arGloss: 'العدد الكتلي', termKcId: 'term.mass_number' },
        { t: 'ar', v: ' يساوي ' },
        { t: 'num', v: String(el.A) },
        { t: 'ar', v: '. احسبي عدد الـ ' },
        { t: 'en', v: 'Neutrons', arGloss: 'النيوترونات', termKcId: 'term.neutron' },
        { t: 'ar', v: '.' },
      ],
      problemSteps: [
        {
          stepId: 'rule',
          labelAr: 'القانون',
          labelEn: 'Rule',
          expectedExpr: 'A - Z',
          hintAr: 'النيوترونات = العدد الكتلي (A) ناقص العدد الذري (Z)',
        },
        {
          stepId: 'sub',
          labelAr: 'التعويض',
          labelEn: 'Substitution',
          expectedExpr: `${el.A} - ${el.Z}`,
          numericAnswer: neutrons,
          tolerance: 0.01,
          hintAr: `عوّضي بـ ${el.A} ناقص ${el.Z}`,
        },
        {
          stepId: 'res',
          labelAr: 'الناتج',
          labelEn: 'Neutrons',
          expectedExpr: String(neutrons),
          numericAnswer: neutrons,
          tolerance: 0.01,
          unit: 'neutrons',
          hintAr: 'اكتبي الناتج النهائي لعدد النيوترونات',
        },
      ],
      interventionCardIds: ['u1-l1-c7', 'u1-l1-c7-alt1'],
      spotlightHintAr: 'تذكري دايماً: العدد الكتلي (A) فوق هو الأكبر (بروتونات + نيوترونات)، نطرح منه العدد الذري (Z) اللي تحت.',
      workedSolutionAr: [
        { t: 'math', latex: `N = A - Z = ${el.A} - ${el.Z} = ${neutrons}`, spokenAr: `${el.A} ناقص ${el.Z} يساوي ${neutrons}` },
      ],
      explanationAr: `عدد النيوترونات = A - Z = ${el.A} - ${el.Z} = ${neutrons} نيوترون.`,
    };
  }

  if (generatorId === 'gen.protons_from_A_N') {
    const candidates = PREP1_ELEMENTS.filter((e) => e.Z >= 6);
    const el = seededPick(candidates, seed);
    const neutrons = el.A - el.Z;
    return {
      itemId: `gen-protons-${el.symbol}-${seed % 10000}`,
      lessonId: 'u1-l1',
      kcId: 'u1.l1.atomic_mass_number',
      termKcId: 'term.atomic_number',
      prereqKcId: 'found.basic_math_ops',
      format: 'problem',
      difficulty: 0.35,
      sourcePage: 7,
      generatorId,
      prompt: [
        { t: 'ar', v: 'عنصر الـ ' },
        { t: 'en', v: 'Mass number', arGloss: 'العدد الكتلي', termKcId: 'term.mass_number' },
        { t: 'ar', v: ' بتاعه ' },
        { t: 'num', v: String(el.A) },
        { t: 'ar', v: ' وفي نواته ' },
        { t: 'num', v: String(neutrons), unit: 'neutrons' },
        { t: 'ar', v: '. احسبي عدد الـ ' },
        { t: 'en', v: 'Protons', arGloss: 'البروتونات', termKcId: 'term.proton' },
        { t: 'ar', v: '.' },
      ],
      problemSteps: [
        {
          stepId: 'rule',
          labelAr: 'القانون',
          labelEn: 'Rule',
          expectedExpr: 'A - N',
          hintAr: 'البروتونات (Z) = العدد الكتلي (A) ناقص النيوترونات (N)',
        },
        {
          stepId: 'res',
          labelAr: 'الناتج',
          labelEn: 'Protons (Z)',
          expectedExpr: String(el.Z),
          numericAnswer: el.Z,
          tolerance: 0.01,
          unit: 'protons',
          hintAr: `اطرحي ${neutrons} من ${el.A}`,
        },
      ],
      interventionCardIds: ['u1-l1-c7', 'u1-l1-c7-alt2'],
      spotlightHintAr: 'بما إن العدد الكتلي = بروتونات + نيوترونات، يبقى البروتونات = العدد الكتلي ناقص النيوترونات.',
      workedSolutionAr: [
        { t: 'math', latex: `p = A - N = ${el.A} - ${neutrons} = ${el.Z}`, spokenAr: `${el.A} ناقص ${neutrons} يساوي ${el.Z}` },
      ],
      explanationAr: `عدد البروتونات = ${el.A} - ${neutrons} = ${el.Z} بروتون (وهو عنصر ${el.nameEn}).`,
    };
  }

  if (generatorId === 'gen.shell_2n2') {
    const levelNames = ['K', 'L', 'M', 'N'];
    const n = (Math.abs(seed) % 4) + 1;
    const cap = computeShellCapacity2n2(n);
    const lvl = levelNames[n - 1];
    return {
      itemId: `gen-2n2-${lvl}-${seed % 10000}`,
      lessonId: 'u1-l1',
      kcId: 'u1.l1.energy_levels',
      termKcId: 'term.energy_level',
      prereqKcId: 'found.basic_math_ops',
      format: 'problem',
      difficulty: 0.1,
      sourcePage: 5,
      generatorId,
      prompt: [
        { t: 'ar', v: 'باستخدام العلاقة ' },
        { t: 'math', latex: '2n^2', spokenAr: 'اتنين إن تربيع' },
        { t: 'ar', v: '، احسبي أقصى عدد إلكترونات يتشبع به مستوى الطاقة ' },
        { t: 'en', v: `${lvl} (n = ${n})`, arGloss: `المستوى رقم ${n}`, termKcId: 'term.energy_level' },
        { t: 'ar', v: '.' },
      ],
      problemSteps: [
        {
          stepId: 'sub',
          labelAr: 'التعويض',
          labelEn: '2 × n²',
          expectedExpr: `2 * ${n}^2`,
          numericAnswer: cap,
          tolerance: 0.01,
          hintAr: `ربّعي رقم المستوى (${n}) الأول وبعدين اضربي في 2`,
        },
        {
          stepId: 'res',
          labelAr: 'الناتج',
          labelEn: 'Electrons',
          expectedExpr: String(cap),
          numericAnswer: cap,
          tolerance: 0.01,
          unit: 'electrons',
          hintAr: `2 × ${n * n} = ${cap}`,
        },
      ],
      interventionCardIds: ['u1-l1-c5', 'u1-l1-c5-alt1'],
      spotlightHintAr: 'خلي بالك: بنحسب n² الأول (يعني n × n) وبعدين نضرب الناتج في 2!',
      workedSolutionAr: [
        { t: 'math', latex: `2n^2 = 2 \\times (${n})^2 = 2 \\times ${n * n} = ${cap}`, spokenAr: `اتنين في ${n} تربيع يساوي ${cap}` },
      ],
      explanationAr: `المستوى ${lvl} رقمه n=${n}، فيتشبع بـ 2 × (${n})² = ${cap} إلكترون.`,
    };
  }

  if (generatorId === 'gen.periodic_location') {
    const candidates = PREP1_ELEMENTS.filter((e) => e.Z >= 3 && e.Z <= 20 && e.Z !== 5 && e.Z !== 14);
    const el = seededPick(candidates, seed);
    const shells = computeShells(el.Z);
    const loc = computePeriodicLocation(el.Z);
    const shellStr = shells.join(', ');
    return {
      itemId: `gen-loc-${el.symbol}-${seed % 10000}`,
      lessonId: 'u1-l2',
      kcId: 'u1.l2.periodic_location',
      termKcId: 'term.period_group',
      prereqKcId: 'u1.l1.energy_levels',
      format: 'mcq',
      difficulty: 0.3,
      sourcePage: 14,
      generatorId,
      prompt: [
        { t: 'ar', v: 'عنصر ' },
        { t: 'chem', formula: `_{${el.Z}}${el.symbol}`, spokenAr: `${el.nameAr} عدده الذري ${el.Z}` },
        { t: 'ar', v: ' توزيعه الإلكتروني (' },
        { t: 'num', v: shellStr },
        { t: 'ar', v: '). فين مكانه في الـ ' },
        { t: 'en', v: 'Modern Periodic Table', arGloss: 'الجدول الدوري الحديث', termKcId: 'term.periodic_table' },
        { t: 'ar', v: '؟' },
      ],
      choices: [
        {
          id: 'correct',
          label: [{ t: 'en', v: `Period ${loc.period}, Group ${loc.groupLabel}`, arGloss: `الدورة ${loc.period}، المجموعة ${loc.groupLabel}`, termKcId: 'term.period_group' }],
          isCorrect: true,
        },
        {
          id: 'swapped',
          label: [{ t: 'en', v: `Period ${shells[shells.length - 1]}, Group ${loc.period}A`, arGloss: 'تبديل الدورة والمجموعة', termKcId: 'term.period_group' }],
          isCorrect: false,
          errorCode: 'CONCEPT',
          misconceptionAr: 'عكستِ بين رقم الدورة (عدد المستويات) ورقم المجموعة (إلكترونات المستوى الأخير).',
        },
        {
          id: 'wrong-period',
          label: [{ t: 'en', v: `Period ${loc.period + 1}, Group ${loc.groupLabel}`, arGloss: 'عدد مستويات زيادة', termKcId: 'term.period_group' }],
          isCorrect: false,
          errorCode: 'CALC',
          misconceptionAr: 'عدّي مستويات الطاقة المشغولة بالراحة.',
        },
        {
          id: 'wrong-group',
          label: [{ t: 'en', v: `Period ${loc.period}, Group ${loc.groupLabel === '0' ? '8A' : '0'}`, arGloss: 'مجموعة مختلفة', termKcId: 'term.period_group' }],
          isCorrect: false,
          errorCode: 'TERM',
          misconceptionAr: 'الغازات الخاملة مجموعتها 0 لما يكون المستوى الأخير مكتمل.',
        },
      ],
      interventionCardIds: ['u1-l2-c3', 'u1-l2-c3-alt1'],
      spotlightHintAr: 'عدّي عدد المستويات = رقم الـ Period، وشوفي آخر مستوى فيه كام إلكترون = رقم الـ Group.',
      workedSolutionAr: [
        { t: 'ar', v: 'التوزيع (' },
        { t: 'num', v: shellStr },
        { t: 'ar', v: '): عدد المستويات ' },
        { t: 'num', v: String(loc.period) },
        { t: 'ar', v: ' يعني ' },
        { t: 'en', v: `Period ${loc.period}`, arGloss: `الدورة ${loc.period}`, termKcId: 'term.period_group' },
        { t: 'ar', v: '، وآخر مستوى يحدد ' },
        { t: 'en', v: `Group ${loc.groupLabel}`, arGloss: `المجموعة ${loc.groupLabel}`, termKcId: 'term.period_group' },
        { t: 'ar', v: '.' },
      ],
      explanationAr: `التوزيع (${shellStr}) فيه ${loc.period} مستويات طاقة، فيقع في Period ${loc.period} و Group ${loc.groupLabel}.`,
    };
  }

  // Default: Density & Float/Sink parametric generator (Foundations + Lesson 3 Density)
  const cases = [
    { nameEn: 'Wood cube', nameAr: 'مكعب خشب', mass: 12, vol: 20 },
    { nameEn: 'Iron piece', nameAr: 'قطعة حديد', mass: 78, vol: 10 },
    { nameEn: 'Cork block', nameAr: 'قطعة فلين', mass: 6, vol: 25 },
    { nameEn: 'Aluminum bar', nameAr: 'سبيكة ألومنيوم', mass: 54, vol: 20 },
  ];
  const c = seededPick(cases, seed);
  const { density, floatsInWater } = computeDensity(c.mass, c.vol);

  return {
    itemId: `gen-density-${seed % 10000}`,
    lessonId: 'u1-l3',
    kcId: 'u1.l3.physical_chemical_props',
    termKcId: 'term.density',
    prereqKcId: 'found.density_float',
    format: 'problem',
    difficulty: 0.25,
    sourcePage: 22,
    generatorId: 'gen.density_calc',
    prompt: [
      { t: 'ar', v: 'معانا ' },
      { t: 'en', v: c.nameEn, arGloss: c.nameAr, termKcId: 'term.density' },
      { t: 'ar', v: ' كتلته ' },
      { t: 'num', v: String(c.mass), unit: 'g' },
      { t: 'ar', v: ' وحجمه ' },
      { t: 'num', v: String(c.vol), unit: 'cm³' },
      { t: 'ar', v: '. احسبي الـ ' },
      { t: 'en', v: 'Density', arGloss: 'الكثافة', termKcId: 'term.density' },
      { t: 'ar', v: ' (وكثافة الماء ' },
      { t: 'num', v: '1', unit: 'g/cm³' },
      { t: 'ar', v: ').' },
    ],
    problemSteps: [
      {
        stepId: 'rule',
        labelAr: 'القانون',
        labelEn: 'Law',
        expectedExpr: 'M / V',
        hintAr: 'الكثافة = الكتلة على الحجم (D = M / V)',
      },
      {
        stepId: 'sub',
        labelAr: 'التعويض',
        labelEn: 'Substitution',
        expectedExpr: `${c.mass} / ${c.vol}`,
        numericAnswer: density,
        tolerance: 0.02,
        hintAr: `اقسمي ${c.mass} على ${c.vol}`,
      },
      {
        stepId: 'res',
        labelAr: 'الناتج والوحدة',
        labelEn: 'Result + Unit',
        expectedExpr: String(density),
        numericAnswer: density,
        tolerance: 0.02,
        unit: 'g/cm3',
        hintAr: 'اكتبي الناتج ومعاه وحدة g/cm³',
      },
    ],
    interventionCardIds: ['u1-l3-c3', 'u1-l3-c3-alt1'],
    spotlightHintAr: 'دايماً الكتلة فوق والحجم تحت: Density = Mass ÷ Volume والوحدة g/cm³.',
    workedSolutionAr: [
      { t: 'math', latex: `D = \\frac{M}{V} = \\frac{${c.mass}}{${c.vol}} = ${density}\\text{ g/cm}^3`, spokenAr: `${c.mass} على ${c.vol} يساوي ${density} جرام لكل سنتيمتر مكعب` },
    ],
    explanationAr: `الكثافة = ${c.mass} ÷ ${c.vol} = ${density} g/cm³، وبما إنها ${floatsInWater ? 'أقل من 1 فتطفو فوق الماء' : 'أكبر من 1 فتغوص في الماء'}.`,
  };
}
