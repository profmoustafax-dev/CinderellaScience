import { lazy, Suspense, useEffect } from 'react';
import { useEngineStore } from './engine/store/useEngineStore';
import { HomeView } from './engine/ui/HomeView';

const LessonStage = lazy(() =>
  import('./engine/ui/LessonStage').then((m) => ({ default: m.LessonStage }))
);
const PracticeLoopView = lazy(() =>
  import('./engine/ui/PracticeLoopView').then((m) => ({ default: m.PracticeLoopView }))
);
const ExamSimulator = lazy(() =>
  import('./engine/exam/ExamSimulator').then((m) => ({ default: m.ExamSimulator }))
);
const DiagnosticView = lazy(() =>
  import('./engine/ui/DiagnosticView').then((m) => ({ default: m.DiagnosticView }))
);
const ProgressHub = lazy(() =>
  import('./engine/ui/ProgressHub').then((m) => ({ default: m.ProgressHub }))
);

const ACTIVE_SUBJECT_ID = 'science-prep1';

function RouteFallback() {
  return (
    <div className="cinderella-shell items-center justify-center">
      <div className="row-start-2 flex flex-col items-center justify-center gap-3 p-6 text-center">
        <div className="w-10 h-10 rounded-2xl bg-[var(--brand-primary)]/15 flex items-center justify-center">
          <div className="w-4 h-4 rounded-full border-2 border-[var(--brand-primary)] border-t-transparent animate-spin" />
        </div>
        <p className="text-xs font-bold text-[var(--ink-secondary)]">ثانية واحدة…</p>
      </div>
    </div>
  );
}

export default function App() {
  const { booted, loadingError, route, manifest, exams, boot, navigate } = useEngineStore();

  useEffect(() => {
    void boot(ACTIVE_SUBJECT_ID);
    const onHashChange = () => {
      const h = window.location.hash;
      navigate(h && h.startsWith('#/') ? h : '#/');
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [boot, navigate]);

  if (!booted) {
    return (
      <div className="cinderella-shell items-center justify-center">
        <div className="row-start-2 flex flex-col items-center justify-center gap-3 p-6 text-center">
          <div className="w-12 h-12 rounded-2xl bg-[var(--brand-primary)]/15 flex items-center justify-center">
            <div className="w-5 h-5 rounded-full border-2 border-[var(--brand-primary)] border-t-transparent animate-spin" />
          </div>
          <p className="text-sm font-bold text-[var(--ink-primary)]">بنجهّز استوديو المذاكرة...</p>
        </div>
      </div>
    );
  }

  if (loadingError) {
    return (
      <div className="cinderella-shell items-center justify-center">
        <div className="row-start-2 surface-card max-w-sm mx-auto p-5 text-center space-y-3">
          <p className="text-sm font-bold text-[var(--ink-primary)]">{loadingError}</p>
          <button
            type="button"
            onClick={() => void boot(ACTIVE_SUBJECT_ID)}
            className="w-full min-h-[48px] rounded-2xl bg-[var(--brand-primary)] text-white font-bold text-sm"
          >
            إعادة المحاولة
          </button>
        </div>
      </div>
    );
  }

  // Hash-only static routing (#/...) — zero GitHub Pages 404s!
  const clean = route.replace(/^#\/?/, '');
  const segments = clean.split('/').filter(Boolean);

  if (segments[0] === 'lesson' && segments[1]) {
    let unitId = segments[1];
    let lessonId = segments[2];
    if (!lessonId) {
      lessonId = segments[1];
      const ownerUnit = manifest?.units.find((u) =>
        u.lessons.some((l) => l.lessonId === lessonId)
      );
      unitId = ownerUnit?.unitId ?? '';
    }
    if (unitId && lessonId) {
      return (
        <Suspense fallback={<RouteFallback />}>
          <LessonStage unitId={unitId} lessonId={lessonId} />
        </Suspense>
      );
    }
  }

  if (segments[0] === 'practice') {
    return (
      <Suspense fallback={<RouteFallback />}>
        <PracticeLoopView lessonFilter={segments[1] ?? 'sprint'} />
      </Suspense>
    );
  }

  if (segments[0] === 'exam' && segments[1]) {
    const requestedExamId = segments[2] ?? segments[1];
    const resolvedExamId = exams[requestedExamId]
      ? requestedExamId
      : Object.keys(exams).find((id) => id.includes('final')) ?? Object.keys(exams)[0];
    if (resolvedExamId) {
      return (
        <Suspense fallback={<RouteFallback />}>
          <ExamSimulator examId={resolvedExamId} />
        </Suspense>
      );
    }
  }

  if (segments[0] === 'diagnostic') {
    return (
      <Suspense fallback={<RouteFallback />}>
        <DiagnosticView />
      </Suspense>
    );
  }

  if (segments[0] === 'progress') {
    return (
      <Suspense fallback={<RouteFallback />}>
        <ProgressHub />
      </Suspense>
    );
  }

  return <HomeView />;
}
