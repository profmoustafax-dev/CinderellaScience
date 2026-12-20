import React, { useEffect, useState } from 'react';
import 'katex/dist/katex.min.css';

interface MathInlineProps {
  latex: string;
  spokenAr: string;
}

export default function MathInline({ latex, spokenAr }: MathInlineProps) {
  const [html, setHtml] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    import('katex')
      .then((mod) => {
        if (!active) return;
        const katex = mod.default ?? mod;
        const rendered = katex.renderToString(latex, {
          throwOnError: false,
          displayMode: false,
          strict: 'ignore',
        });
        setHtml(rendered);
      })
      .catch(() => {
        if (active) setHtml(null);
      });
    return () => {
      active = false;
    };
  }, [latex]);

  if (!html) {
    return (
      <bdi
        dir="ltr"
        lang="en"
        translate="no"
        aria-label={spokenAr}
        className="bidi-ltr-inline font-mono text-[0.95em] px-1 rounded bg-[var(--bg-subtle)]"
      >
        {latex}
      </bdi>
    );
  }

  return (
    <bdi
      dir="ltr"
      lang="en"
      translate="no"
      aria-label={spokenAr}
      className="bidi-ltr-inline mx-0.5 align-baseline"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
