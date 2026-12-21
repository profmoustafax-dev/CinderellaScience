import React, { useState } from 'react';
import { X, ZoomIn } from 'lucide-react';
import type { VisualPrimitiveKind } from '../types';
import { playTapSfx } from '../audio/sfx';
import { assetUrl } from '../../lib/apiConfig';

/**
 * LAW 05 (v1.2) — Scientific Illustration Renderer + Parameterized Core Visual Primitives
 * - Supports compressed WebP / SVG `imageAsset` (<= 45 KB) and sanitized inline `svgAsset` (<= 16 KB)
 * - 1-tap full-viewport zoom lightbox (`zoomable: true`) for crisp mobile inspection
 * - Subject-agnostic parameterized fallbacks for comparison tables, pipelines, hubs, and labeled diagrams
 */

interface VisualAnchorProps {
  primitive?: VisualPrimitiveKind;
  params?: Record<string, unknown>;
  svgAsset?: string;
  imageAsset?: string;
  packBasePath?: string;
  zoomable?: boolean;
  altAr: string;
  overlayHotspots?: Array<{ id: string; num: number; xPct: number; yPct: number }>;
  onHotspotSelect?: (id: string) => void;
  selectedHotspotId?: string | null;
  labeledMap?: Record<string, string>;
}

function sanitizeSvg(raw: string): string | null {
  if (!raw || raw.length > 16384) return null;
  if (/<script|on\w+\s*=|javascript:/i.test(raw)) return null;
  if (!raw.trim().startsWith('<svg')) return null;
  return raw;
}

function resolveAssetUrl(asset: string, packBasePath?: string): string {
  if (!asset) return '';
  if (/^(https?:|data:|blob:)/i.test(asset)) {
    return asset;
  }
  if (asset.startsWith('./') || asset.startsWith('/')) {
    return assetUrl(asset);
  }
  const base = (packBasePath || './subjects/science-prep1').replace(/\/+$/, '');
  return assetUrl(`${base}/${asset.replace(/^\/+/, '')}`);
}

const HubMapVisual: React.FC<{ params: Record<string, unknown> }> = ({ params }) => {
  const center = String(params.center ?? '');
  const nodes = (params.nodes as Array<{ id: string; label: string; active?: boolean }>) ?? [];
  const activeIdx = typeof params.activeIndex === 'number' ? params.activeIndex : -1;

  return (
    <svg viewBox="0 0 360 156" className="w-full h-auto max-h-[var(--visual-max-h,165px)]" role="img" aria-label={center}>
      {nodes.map((node, i) => {
        const angle = (i / Math.max(1, nodes.length)) * Math.PI * 2 - Math.PI / 2;
        const rx = 122;
        const ry = 54;
        const nx = 180 + Math.cos(angle) * rx;
        const ny = 78 + Math.sin(angle) * ry;
        const isLit = activeIdx === -1 || activeIdx === i || Boolean(node.active);
        return (
          <g key={node.id}>
            <line
              x1="180"
              y1="78"
              x2={nx}
              y2={ny}
              stroke={isLit ? 'var(--brand-primary)' : 'var(--border-hairline)'}
              strokeWidth={isLit ? 2.2 : 1.3}
              strokeDasharray={isLit ? undefined : '4 3'}
            />
            <rect
              x={nx - 52}
              y={ny - 16}
              width="104"
              height="32"
              rx="10"
              fill={isLit ? 'var(--bg-surface)' : 'var(--bg-subtle)'}
              stroke={isLit ? 'var(--brand-primary)' : 'var(--border-hairline)'}
              strokeWidth={isLit ? 1.8 : 1}
              opacity={isLit ? 1 : 0.65}
            />
            <text
              x={nx}
              y={ny + 4}
              textAnchor="middle"
              fontSize="10.5"
              fontWeight={isLit ? '700' : '500'}
              fill="var(--ink-primary)"
            >
              {node.label.slice(0, 18)}
            </text>
          </g>
        );
      })}
      <rect x="126" y="56" width="108" height="44" rx="14" fill="var(--brand-primary)" />
      <text x="180" y="82" textAnchor="middle" fontSize="11.5" fontWeight="700" fill="#FFFFFF">
        {center.slice(0, 18)}
      </text>
    </svg>
  );
};

const StepPipelineVisual: React.FC<{ params: Record<string, unknown> }> = ({ params }) => {
  const steps = (params.steps as Array<{ label: string; sub?: string }>) ?? [];
  const activeIndex = typeof params.activeIndex === 'number' ? params.activeIndex : -1;

  return (
    <div dir="ltr" className="w-full flex items-center justify-center gap-1.5 px-2 py-2 overflow-hidden">
      {steps.map((st, idx) => {
        const isLit = activeIndex === -1 || idx <= activeIndex;
        const isCurrent = idx === activeIndex;
        return (
          <React.Fragment key={idx}>
            <div
              className={`flex-1 min-w-0 rounded-xl px-2 py-2 text-center border transition-colors ${
                isCurrent
                  ? 'bg-[var(--brand-primary)] text-white border-transparent'
                  : isLit
                    ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] border-[var(--brand-primary)]'
                    : 'bg-[var(--bg-subtle)] text-[var(--ink-secondary)] border-[var(--border-hairline)] opacity-65'
              }`}
            >
              <div className="text-[11px] font-bold truncate">{st.label}</div>
              {st.sub && <div className="text-[10px] opacity-85 truncate mt-0.5 tabular-nums">{st.sub}</div>}
            </div>
            {idx < steps.length - 1 && (
              <span className="text-[var(--brand-primary)] font-bold text-sm shrink-0" aria-hidden="true">
                →
              </span>
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
};

const CausalChainVisual: React.FC<{ params: Record<string, unknown> }> = ({ params }) => {
  const links = (params.links as Array<{ label: string; detail?: string }>) ?? [];
  const activeIndex = typeof params.activeIndex === 'number' ? params.activeIndex : -1;

  return (
    <div dir="ltr" className="w-full flex items-center justify-center gap-1.5 px-1.5 py-2">
      {links.map((lk, idx) => {
        const isLit = activeIndex === -1 || idx === activeIndex;
        return (
          <React.Fragment key={idx}>
            <div
              className={`flex-1 min-w-0 rounded-xl px-2.5 py-2 text-center border ${
                isLit
                  ? 'bg-[var(--brand-rose-soft)] border-[var(--brand-rose)] text-[var(--ink-primary)]'
                  : 'bg-[var(--bg-subtle)] border-[var(--border-hairline)] text-[var(--ink-secondary)] opacity-65'
              }`}
            >
              <div className="text-[11px] font-bold leading-snug">{lk.label}</div>
              {lk.detail && <div className="text-[10px] mt-0.5 opacity-85">{lk.detail}</div>}
            </div>
            {idx < links.length - 1 && (
              <span className="text-[var(--brand-rose)] font-bold text-sm shrink-0">→</span>
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
};

const ComparisonMiniVisual: React.FC<{ params: Record<string, unknown> }> = ({ params }) => {
  const headers = (params.headers as string[]) ?? ['A', 'B'];
  const rows = (params.rows as Array<{ label: string; values: string[] }>) ?? [];

  return (
    <div className="w-full overflow-x-auto rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs">
      <div
        className="grid bg-[var(--bg-subtle)] font-bold text-[var(--ink-primary)] border-b border-[var(--border-hairline)] min-w-0"
        style={{ gridTemplateColumns: `1.1fr repeat(${headers.length}, minmax(0, 1fr))` }}
      >
        <div className="px-2 py-1.5 text-[11px]" dir="ltr">Compare</div>
        {headers.map((h, i) => (
          <div key={i} dir="ltr" className="px-2 py-1.5 text-center text-[11px] text-[var(--brand-primary)]">
            {h}
          </div>
        ))}
      </div>
      {rows.slice(0, 4).map((r, rIdx) => (
        <div
          key={rIdx}
          className="grid border-b last:border-b-0 border-[var(--border-hairline)] min-w-0"
          style={{ gridTemplateColumns: `1.1fr repeat(${headers.length}, minmax(0, 1fr))` }}
        >
          <div className="px-2 py-1.5 font-semibold text-[11px] text-[var(--ink-secondary)] break-words">
            {r.label}
          </div>
          {r.values.map((v, cIdx) => (
            <div key={cIdx} dir="ltr" className="px-2 py-1.5 text-center text-[11px] font-semibold tabular-nums break-words">
              {v}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
};

const LabeledDiagramVisual: React.FC<{
  params: Record<string, unknown>;
  onHotspotSelect?: (id: string) => void;
  selectedHotspotId?: string | null;
  labeledMap?: Record<string, string>;
}> = ({ params, onHotspotSelect, selectedHotspotId, labeledMap }) => {
  const [zoomed, setZoomed] = useState(false);
  const shapes = (params.shapes as Array<Record<string, unknown>>) ?? [];
  const hotspots =
    (params.hotspots as Array<{ id: string; num: number; x: number; y: number; hint?: string }>) ?? [];

  return (
    <div className="relative w-full flex flex-col items-center">
      <svg
        viewBox={zoomed ? '30 15 300 135' : '0 0 360 165'}
        className="w-full h-auto max-h-[var(--visual-max-h,165px)] transition-all duration-200"
      >
        {shapes.map((sh, i) => {
          const kind = String(sh.kind ?? 'circle');
          if (kind === 'circle') {
            return (
              <circle
                key={i}
                cx={Number(sh.cx ?? 180)}
                cy={Number(sh.cy ?? 82)}
                r={Number(sh.r ?? 24)}
                fill={String(sh.fill ?? 'none')}
                stroke={String(sh.stroke ?? 'var(--brand-primary)')}
                strokeWidth={Number(sh.sw ?? 2)}
                strokeDasharray={sh.dash ? String(sh.dash) : undefined}
              />
            );
          }
          if (kind === 'rect') {
            return (
              <rect
                key={i}
                x={Number(sh.x ?? 40)}
                y={Number(sh.y ?? 30)}
                width={Number(sh.w ?? 80)}
                height={Number(sh.h ?? 40)}
                rx={Number(sh.rx ?? 8)}
                fill={String(sh.fill ?? 'var(--bg-subtle)')}
                stroke={String(sh.stroke ?? 'var(--brand-primary)')}
                strokeWidth={Number(sh.sw ?? 1.8)}
              />
            );
          }
          if (kind === 'line') {
            return (
              <line
                key={i}
                x1={Number(sh.x1 ?? 0)}
                y1={Number(sh.y1 ?? 0)}
                x2={Number(sh.x2 ?? 100)}
                y2={Number(sh.y2 ?? 100)}
                stroke={String(sh.stroke ?? 'var(--ink-secondary)')}
                strokeWidth={Number(sh.sw ?? 1.8)}
                strokeDasharray={sh.dash ? String(sh.dash) : undefined}
              />
            );
          }
          if (kind === 'text') {
            return (
              <text
                key={i}
                x={Number(sh.x ?? 180)}
                y={Number(sh.y ?? 82)}
                textAnchor="middle"
                fontSize={Number(sh.size ?? 11)}
                fontWeight="700"
                fill={String(sh.fill ?? 'var(--ink-primary)')}
              >
                {String(sh.text ?? '')}
              </text>
            );
          }
          return null;
        })}

        {hotspots.map((hs) => {
          const isSelected = selectedHotspotId === hs.id;
          const assigned = labeledMap?.[hs.id];
          return (
            <g
              key={hs.id}
              onClick={() => {
                playTapSfx();
                onHotspotSelect?.(hs.id);
              }}
              className="cursor-pointer"
              role="button"
              tabIndex={0}
            >
              <circle cx={hs.x} cy={hs.y} r="22" fill="transparent" />
              <circle
                cx={hs.x}
                cy={hs.y}
                r="13"
                fill={
                  isSelected
                    ? 'var(--brand-rose)'
                    : assigned
                      ? 'var(--state-mastery)'
                      : 'var(--brand-primary)'
                }
                stroke="#FFFFFF"
                strokeWidth="2"
              />
              <text x={hs.x} y={hs.y + 4} textAnchor="middle" fontSize="11" fontWeight="700" fill="#FFFFFF">
                {hs.num}
              </text>
            </g>
          );
        })}
      </svg>

      {hotspots.length > 0 && (
        <button
          type="button"
          onClick={() => {
            playTapSfx();
            setZoomed((z) => !z);
          }}
          data-guide="دوسي هنا عشان تكبّري أو تصغّري الرسم العلمي وتشوفي التفاصيل بوضوح"
          className="absolute top-1 inset-inline-end-1 min-h-[34px] px-2.5 rounded-lg bg-[var(--bg-surface)]/90 border border-[var(--border-hairline)] text-[11px] font-semibold text-[var(--ink-secondary)]"
        >
          {zoomed ? 'Zoom Out' : 'Zoom In'}
        </button>
      )}
    </div>
  );
};

export const VisualAnchor: React.FC<VisualAnchorProps> = ({
  primitive,
  params = {},
  svgAsset,
  imageAsset,
  packBasePath,
  zoomable,
  altAr,
  overlayHotspots,
  onHotspotSelect,
  selectedHotspotId,
  labeledMap,
}) => {
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const canZoom = zoomable ?? Boolean(imageAsset || svgAsset);

  if (imageAsset) {
    const src = resolveAssetUrl(imageAsset, packBasePath);
    const hasOverlayHotspots = Boolean(overlayHotspots && overlayHotspots.length > 0);
    return (
      <>
        <div className="relative w-full flex items-center justify-center rounded-2xl bg-white dark:bg-[#1C1830] p-1.5 border border-[var(--border-hairline)] overflow-hidden">
          <div className="relative inline-flex items-center justify-center max-w-full">
            <img
              src={src}
              alt={altAr}
              loading="eager"
              decoding="async"
              onClick={() => {
                if (!canZoom || hasOverlayHotspots) return;
                playTapSfx();
                setLightboxOpen(true);
              }}
              className={`w-full h-auto max-h-[var(--visual-max-h,145px)] object-contain select-none rounded-xl ${
                canZoom && !hasOverlayHotspots ? 'cursor-zoom-in' : ''
              }`}
            />

            {hasOverlayHotspots &&
              overlayHotspots!.map((hs) => {
                const isSelected = selectedHotspotId === hs.id;
                const assigned = Boolean(labeledMap?.[hs.id]);
                return (
                  <button
                    key={hs.id}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      playTapSfx();
                      onHotspotSelect?.(hs.id);
                    }}
                    aria-label={`Select part ${hs.num}`}
                    style={{
                      left: `${hs.xPct}%`,
                      top: `${hs.yPct}%`,
                      transform: 'translate(-50%, -50%)',
                    }}
                    className="absolute min-w-[44px] min-h-[44px] flex items-center justify-center cursor-pointer"
                  >
                    <span
                      className={`w-7 h-7 rounded-full border-2 border-white shadow-md text-xs font-extrabold text-white flex items-center justify-center transition-transform ${
                        isSelected
                          ? 'bg-[var(--brand-rose)] scale-115 ring-4 ring-[var(--brand-rose)]/30'
                          : assigned
                            ? 'bg-[var(--state-mastery)]'
                            : 'bg-[var(--brand-primary)]'
                      }`}
                    >
                      {hs.num}
                    </span>
                  </button>
                );
              })}
          </div>

          {canZoom && (
            <button
              type="button"
              dir="ltr"
              onClick={() => {
                playTapSfx();
                setLightboxOpen(true);
              }}
              aria-label="Zoom scientific figure"
              data-guide="دوسي هنا عشان تكبّري الرسم العلمي وتملي بيه الشاشة"
              className="absolute top-2 right-2 min-h-[26px] px-2 rounded-lg bg-[var(--ink-primary)]/80 text-[var(--bg-canvas)] text-[10px] font-bold flex items-center gap-1 shadow-sm tap-tactile"
            >
              <ZoomIn className="w-3 h-3" />
              Zoom
            </button>
          )}
        </div>

        {lightboxOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={altAr}
            onClick={() => {
              playTapSfx();
              setLightboxOpen(false);
            }}
            className="fixed inset-0 z-[70] bg-black/82 backdrop-blur-xs flex flex-col items-center justify-center p-3 sm:p-5"
          >
            <div
              className="w-full max-w-3xl max-h-[90dvh] rounded-3xl bg-white dark:bg-[#1C1830] p-3 sm:p-4 shadow-2xl flex flex-col gap-2.5 overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs sm:text-sm font-bold text-[var(--ink-primary)] leading-snug">
                  {altAr}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    playTapSfx();
                    setLightboxOpen(false);
                  }}
                  aria-label="Close zoom"
                  className="min-w-[44px] min-h-[44px] px-3 rounded-xl bg-[var(--bg-subtle)] text-[var(--ink-primary)] text-xs font-bold flex items-center justify-center gap-1 shrink-0 tap-tactile"
                >
                  <X className="w-4 h-4" />
                  Close
                </button>
              </div>
              <div className="flex-1 min-h-0 overflow-auto flex items-center justify-center rounded-2xl bg-[#FAF9FC] dark:bg-[#151226] p-2">
                <img
                  src={src}
                  alt={altAr}
                  className="w-full h-auto max-h-[72dvh] object-contain select-none"
                />
              </div>
            </div>
          </div>
        )}
      </>
    );
  }

  if (svgAsset) {
    const clean = sanitizeSvg(svgAsset);
    if (clean) {
      return (
        <>
          <div className="relative w-full flex items-center justify-center rounded-2xl bg-white dark:bg-[#1C1830] p-1.5 border border-[var(--border-hairline)] overflow-hidden">
            <div
              role="img"
              aria-label={altAr}
              onClick={() => {
                if (!canZoom) return;
                playTapSfx();
                setLightboxOpen(true);
              }}
              className={`w-full flex items-center justify-center [&>svg]:w-full [&>svg]:h-auto [&>svg]:max-h-[var(--visual-max-h,145px)] ${canZoom ? 'cursor-zoom-in' : ''}`}
              dangerouslySetInnerHTML={{ __html: clean }}
            />
            {canZoom && (
              <button
                type="button"
                dir="ltr"
                onClick={() => {
                  playTapSfx();
                  setLightboxOpen(true);
                }}
                aria-label="Zoom scientific figure"
                className="absolute top-2 right-2 min-h-[26px] px-2 rounded-lg bg-[var(--ink-primary)]/80 text-[var(--bg-canvas)] text-[10px] font-bold flex items-center gap-1 shadow-sm tap-tactile"
              >
                <ZoomIn className="w-3 h-3" />
                Zoom
              </button>
            )}
          </div>

          {lightboxOpen && (
            <div
              role="dialog"
              aria-modal="true"
              aria-label={altAr}
              onClick={() => {
                playTapSfx();
                setLightboxOpen(false);
              }}
              className="fixed inset-0 z-[70] bg-black/82 backdrop-blur-xs flex flex-col items-center justify-center p-3 sm:p-5"
            >
              <div
                className="w-full max-w-3xl max-h-[90dvh] rounded-3xl bg-white dark:bg-[#1C1830] p-3 sm:p-4 shadow-2xl flex flex-col gap-2.5 overflow-hidden"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs sm:text-sm font-bold text-[var(--ink-primary)] leading-snug">
                    {altAr}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      playTapSfx();
                      setLightboxOpen(false);
                    }}
                    aria-label="Close zoom"
                    className="min-w-[44px] min-h-[44px] rounded-xl bg-[var(--bg-subtle)] text-[var(--ink-primary)] flex items-center justify-center shrink-0 tap-tactile"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <div
                  className="flex-1 min-h-0 overflow-auto flex items-center justify-center rounded-2xl bg-[#FAF9FC] dark:bg-[#151226] p-2 [&>svg]:w-full [&>svg]:h-auto [&>svg]:max-h-[72dvh]"
                  dangerouslySetInnerHTML={{ __html: clean }}
                />
              </div>
            </div>
          )}
        </>
      );
    }
  }

  return (
    <div
      className="w-full flex items-center justify-center rounded-2xl bg-[var(--bg-subtle)]/55 p-1.5 sm:p-2 border border-[var(--border-hairline)] min-h-[72px]"
      aria-label={altAr}
    >
      {primitive === 'HubMap' && <HubMapVisual params={params} />}
      {primitive === 'StepPipeline' && <StepPipelineVisual params={params} />}
      {primitive === 'CausalChain' && <CausalChainVisual params={params} />}
      {primitive === 'ComparisonMini' && <ComparisonMiniVisual params={params} />}
      {primitive === 'LabeledDiagram' && (
        <LabeledDiagramVisual
          params={params}
          onHotspotSelect={onHotspotSelect}
          selectedHotspotId={selectedHotspotId}
          labeledMap={labeledMap}
        />
      )}
      {!primitive && (
        <div className="text-xs text-[var(--ink-secondary)] text-center px-3 py-4">{altAr}</div>
      )}
    </div>
  );
};
