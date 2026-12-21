import { z } from 'zod';

const RichSpanSchema = z.discriminatedUnion('t', [
  z.object({ t: z.literal('ar'), v: z.string().min(1) }),
  z.object({ t: z.literal('en_text'), v: z.string().min(1) }),
  z.object({ t: z.literal('en'), v: z.string().min(1), arGloss: z.string().min(1), termKcId: z.string().min(1) }),
  z.object({ t: z.literal('term'), v: z.string().min(1), arGloss: z.string().min(1) }),
  z.object({ t: z.literal('math'), latex: z.string().min(1), spokenAr: z.string().min(1) }),
  z.object({ t: z.literal('chem'), formula: z.string().min(1), spokenAr: z.string().min(1) }),
  z.object({ t: z.literal('num'), v: z.string().min(1), unit: z.string().optional() }),
]);

export const SubjectPackManifestSchema = z.object({
  schemaVersion: z.literal('1.0.0'),
  engineRange: z.string(),
  packId: z.string().min(1),
  packVersion: z.number().int().positive(),
  sha256: z.string().min(8),
  subjectId: z.string().min(1),
  subjectNameAr: z.string().min(1),
  subjectNameEn: z.string().min(1),
  grade: z.literal('prep1'),
  schoolTrack: z.literal('official-language'),
  term: z.union([z.literal(1), z.literal(2)]),
  needsMath: z.boolean(),
  instructionLanguage: z.literal('ar-EG'),
  examLanguage: z.union([z.literal('en'), z.literal('ar')]),
  numerals: z.union([z.literal('latn'), z.literal('arab')]),
  textbookAuthority: z.object({
    officialTitleVerbatim: z.string().min(1),
    editionYear: z.string().min(1),
    sourceFiles: z.array(z.string()).min(1),
    tocHash: z.string().min(8),
    verificationStatus: z.union([z.literal('verified'), z.literal('pending')]),
  }),
  units: z.array(
    z.object({
      unitId: z.string().min(1),
      officialOrder: z.number().int().positive(),
      officialTitleVerbatim: z.string().min(1),
      dataFile: z.string().min(1),
      status: z.union([z.literal('ready'), z.literal('pending_pack')]),
      lessons: z.array(
        z.object({
          lessonId: z.string().min(1),
          officialOrder: z.number().int().positive(),
          officialTitleVerbatim: z.string().min(1),
          textbookPages: z.tuple([z.number(), z.number()]),
          kcIds: z.array(z.string()),
          audioFiles: z.array(z.string()),
        })
      ),
    })
  ).min(1),
  exams: z.array(
    z.object({
      examId: z.string().min(1),
      titleAr: z.string().min(1),
      titleEn: z.string().min(1),
      unitScope: z.array(z.string()),
      dataFile: z.string().min(1),
    })
  ),
});

export const AtomicCardSchema = z.object({
  cardId: z.string().min(1),
  lessonId: z.string().min(1),
  kcId: z.string().min(1),
  newAtoms: z.literal(1),
  kind: z.enum(['hook', 'overview', 'concept', 'worked_step', 'faded_step', 'synthesis', 'recap', 'alt']),
  sourcePage: z.number().int().positive(),
  estLines: z.number().int().positive().max(8),
  compound: z
    .object({
      groupId: z.string().min(1),
      topology: z.enum(['AGGREGATED_HUB', 'SEQUENTIAL_PIPELINE', 'CAUSAL_CHAIN']),
      role: z.enum(['OVERVIEW', 'PART', 'SYNTHESIS', 'BLIND_RECALL']),
      index: z.number().int().optional(),
      total: z.number().int().positive(),
    })
    .optional(),
  title: z.array(RichSpanSchema).min(1),
  body: z.array(RichSpanSchema).min(1),
  visual: z.object({
    primitive: z
      .enum([
        'HubMap',
        'StepPipeline',
        'CausalChain',
        'NumberLine',
        'CoordinateGrid',
        'ComparisonMini',
        'LabeledDiagram',
      ])
      .optional(),
    params: z.record(z.string(), z.unknown()).optional(),
    svgAsset: z.string().optional(),
    imageAsset: z.string().optional(),
    zoomable: z.boolean().optional(),
    altAr: z.string().min(1),
  }),
  microCheck: z.object({
    kind: z.enum(['predict', 'pick_one', 'tap_hotspot', 'order', 'slider', 'confidence_wrap']),
    prompt: z.array(RichSpanSchema).min(1),
    choices: z
      .array(
        z.object({
          id: z.string().min(1),
          label: z.array(RichSpanSchema).min(1),
          isCorrect: z.boolean().optional(),
          errorTag: z.string().optional(),
          feedbackAr: z.string().optional(),
        })
      )
      .optional(),
    correctOrder: z.array(z.string()).optional(),
    targetValue: z.number().optional(),
    min: z.number().optional(),
    max: z.number().optional(),
    unit: z.string().optional(),
  }),
  deepAudio: z.object({
    src: z.string().min(1),
    durationSec: z.number().min(15).max(60),
    speechAr: z.string().min(40),
    transcript: z.array(RichSpanSchema).min(1),
  }),
  altCardIds: z.tuple([z.string().min(1), z.string().min(1)]),
});

export const UnitPackSchema = z.object({
  unitId: z.string().min(1),
  officialOrder: z.number().int().positive(),
  officialTitleVerbatim: z.string().min(1),
  lessons: z.array(
    z.object({
      lessonId: z.string().min(1),
      officialOrder: z.number().int().positive(),
      officialTitleVerbatim: z.string().min(1),
      textbookPages: z.tuple([z.number(), z.number()]),
      summaryAr: z.string().min(1),
      cards: z.array(AtomicCardSchema).min(1),
      altCards: z.record(z.string(), AtomicCardSchema),
      practiceItems: z.array(z.record(z.string(), z.unknown())),
    })
  ),
});

export const ExamBlueprintSchema = z.object({
  examId: z.string().min(1),
  titleAr: z.string().min(1),
  titleEn: z.string().min(1),
  totalMarks: z.number().positive(),
  suggestedMinutes: z.number().positive(),
  source: z.string().min(1),
  sections: z
    .array(
      z.object({
        sectionId: z.string().min(1),
        titleEn: z.string().min(1),
        titleAr: z.string().min(1),
        marksPerItem: z.number().positive(),
        items: z.array(z.record(z.string(), z.unknown())).min(1),
      })
    )
    .min(1),
});

/**
 * BiDi Hygiene check: warns if bare Latin letters appear inside Arabic spans.
 */
export function auditBiDiSpans(spans: Array<{ t: string; v?: string }>): string[] {
  const issues: string[] = [];
  for (const s of spans) {
    if (s.t === 'ar' && s.v && /[A-Za-z]{2,}/.test(s.v)) {
      issues.push(`Bare Latin in Arabic span: "${s.v}"`);
    }
  }
  return issues;
}
