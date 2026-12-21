import React, { Suspense, lazy } from 'react';
import type { RichSpan } from '../types';
import { playTapSfx } from '../audio/sfx';

const LazyMathInline = lazy(() => import('./MathInline'));

/**
 * LAW 04 & LAW 16 — BiDi RichSpan AST Renderer
 * - Wraps 100% of English terms, formulas, units, and numbers in <bdi dir="ltr" lang="en" translate="no">
 * - Never shows parenthetical Arabic crutches beside English terms on teaching cards
 * - Tapping an English term pill reveals the Arabic gloss + plays pronunciation audio
 */

interface RichTextProps {
  spans: RichSpan[];
  onTermTap?: (term: { v: string; arGloss: string; termKcId: string }) => void;
  className?: string;
}

function formatChemFormula(formula: string): React.ReactNode {
  // Convert _{11} / ^{23} or digits after letters cleanly into sub/sup elements
  const parts: React.ReactNode[] = [];
  const regex = /(\^\{[^}]+\}|\^[\d+-]+|_\{[^}]+\}|_\d+|→)/g;
  let lastIndex = 0;
  let m: RegExpExecArray | null;
  let key = 0;
  while ((m = regex.exec(formula)) !== null) {
    if (m.index > lastIndex) {
      parts.push(<span key={key++}>{formula.slice(lastIndex, m.index)}</span>);
    }
    const tok = m[0];
    if (tok === '→') {
      parts.push(
        <span key={key++} className="mx-1 font-bold text-[var(--brand-primary)]">
          →
        </span>
      );
    } else if (tok.startsWith('^')) {
      const inner = tok.startsWith('^{') ? tok.slice(2, -1) : tok.slice(1);
      parts.push(<sup key={key++} className="text-[0.72em] leading-none">{inner}</sup>);
    } else if (tok.startsWith('_')) {
      const inner = tok.startsWith('_{') ? tok.slice(2, -1) : tok.slice(1);
      parts.push(<sub key={key++} className="text-[0.72em] leading-none">{inner}</sub>);
    }
    lastIndex = regex.lastIndex;
  }
  if (lastIndex < formula.length) {
    parts.push(<span key={key++}>{formula.slice(lastIndex)}</span>);
  }
  return parts;
}

export const RichText: React.FC<RichTextProps> = ({ spans, onTermTap, className }) => {
  return (
    <span className={className}>
      {spans.map((span, idx) => {
        if (span.t === 'ar') {
          return <React.Fragment key={idx}>{span.v}</React.Fragment>;
        }

        if (span.t === 'en_text') {
          return (
            <span key={idx} dir="ltr" lang="en" className="bidi-en-text">
              {span.v}
            </span>
          );
        }

        if (span.t === 'en') {
          return (
            <bdi
              key={idx}
              dir="ltr"
              lang="en"
              translate="no"
              role="button"
              tabIndex={0}
              data-guide-skip="decorative"
              onClick={(e) => {
                e.stopPropagation();
                playTapSfx();
                onTermTap?.({ v: span.v, arGloss: span.arGloss, termKcId: span.termKcId });
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onTermTap?.({ v: span.v, arGloss: span.arGloss, termKcId: span.termKcId });
                }
              }}
              className="bidi-en-pill"
              title="Tap for meaning & pronunciation"
            >
              {span.v}
            </bdi>
          );
        }

        if (span.t === 'term') {
          return (
            <span
              key={idx}
              role="button"
              tabIndex={0}
              onClick={(e) => {
                e.stopPropagation();
                onTermTap?.({ v: span.v, arGloss: span.arGloss, termKcId: `term.${span.v}` });
              }}
              className="bidi-term-ar"
            >
              {span.v}
            </span>
          );
        }

        if (span.t === 'chem') {
          return (
            <bdi
              key={idx}
              dir="ltr"
              lang="en"
              translate="no"
              aria-label={span.spokenAr}
              className="bidi-ltr-inline font-semibold px-1.5 py-0.5 mx-0.5 rounded-lg bg-[var(--bg-subtle)] text-[var(--ink-primary)]"
            >
              {formatChemFormula(span.formula)}
            </bdi>
          );
        }

        if (span.t === 'num') {
          return (
            <bdi
              key={idx}
              dir="ltr"
              lang="en"
              translate="no"
              className="bidi-ltr-inline font-semibold tabular-nums mx-0.5"
            >
              {span.v}
              {span.unit ? `\u00A0${span.unit}` : ''}
            </bdi>
          );
        }

        if (span.t === 'math') {
          return (
            <Suspense
              key={idx}
              fallback={
                <bdi dir="ltr" lang="en" translate="no" className="bidi-ltr-inline font-mono">
                  {span.latex}
                </bdi>
              }
            >
              <LazyMathInline latex={span.latex} spokenAr={span.spokenAr} />
            </Suspense>
          );
        }

        return null;
      })}
    </span>
  );
};
