import type { DiveSite, ReefShape } from '../lib/diveSites'
import type { Lang } from '../lib/i18n'
import { computeReefSplit, strengthMeta, type CurrentStrength } from '../lib/oceanCurrents'

interface ReefSplitDiagramProps {
  site: DiveSite
  directionDeg: number
  velocityKn: number
  strength: CurrentStrength
  lang: Lang
}

function resolveShape(site: DiveSite): ReefShape {
  if (site.reefShape) return site.reefShape
  if (site.siteType === 'wall') return 'wall'
  if (site.siteType === 'channel') return 'channel'
  if (site.siteType === 'wreck') return 'wreck'
  return 'thila'
}

/** Berechnet aufrechte Label-Position auf einem Kreis um (cx, cy) für Kompasswinkel deg (0=N, 90=O) */
function polar(cx: number, cy: number, r: number, deg: number): { x: number; y: number } {
  const rad = ((deg - 90) * Math.PI) / 180
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) }
}

export function ReefSplitDiagram({
  site,
  directionDeg,
  velocityKn,
  strength,
  lang,
}: ReefSplitDiagramProps) {
  const safeDir = Number.isFinite(directionDeg) ? directionDeg : 0
  const safeVel = Number.isFinite(velocityKn) ? Math.max(0, velocityKn) : 0
  const split = computeReefSplit(safeDir, safeVel, site, lang)
  const meta = strengthMeta(strength, lang)
  const shape = resolveShape(site)
  const reefRot = site.reefAxisDeg ?? 20
  const cx = 170
  const cy = 112

  // Aufrechte Callout-Positionen (nie kopfueber!)
  const splitPtPos = polar(cx, cy, 74, split.incomingFromDeg)
  const leftSplitPos = polar(cx, cy, 86, (split.leeDeg - 72 + 360) % 360)
  const rightSplitPos = polar(cx, cy, 86, (split.leeDeg + 72) % 360)
  const leePos = polar(cx, cy, 76, split.leeDeg)

  const intensityText =
    split.splitIntensity === 'strong'
      ? lang === 'de' ? 'Deutlicher Split · starke Flanken' : 'Sharp split · strong flanks'
      : split.splitIntensity === 'clear'
        ? lang === 'de' ? 'Klarer Split an der Riffkante' : 'Clear split at reef edge'
        : lang === 'de' ? 'Sanfter Split · entspannter Drift' : 'Gentle split · relaxed drift'

  return (
    <div className="rounded-3xl border border-line bg-surface-2 p-3.5 shadow-xs" data-testid="reef-split-card">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-muted">
          {lang === 'de' ? 'Splits am Riff (Nord-oben)' : 'Reef Splits (North-up)'}
        </span>
        <span className="rounded-full bg-surface px-2.5 py-0.5 text-[10.5px] font-semibold text-ink">
          {intensityText}
        </span>
      </div>

      {/* Taktisches Unterwasser-Instrument (immer dunkler Ozean-Kontrast fuer maximale Lesbarkeit) */}
      <div className="overflow-hidden rounded-2xl border border-line/60">
        <svg
          viewBox="0 0 340 224"
          className="block h-[220px] w-full select-none"
          role="img"
          aria-label={lang === 'de' ? 'Riff-Split-Diagramm mit Split-Punkt, beiden Splits und Stromschatten' : 'Reef split diagram with split point, both splits and lee'}
        >
          <defs>
            <radialGradient id="oceanBg" cx="50%" cy="50%" r="65%">
              <stop offset="0%" stopColor="#0d3b54" />
              <stop offset="100%" stopColor="#051724" />
            </radialGradient>
            <radialGradient id="reefSlope" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#22b8cf" stopOpacity="0.55" />
              <stop offset="70%" stopColor="#0c8599" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#0b7285" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="leeShade" x1="0%" y1="100%" x2="0%" y2="0%">
              <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.03" />
            </linearGradient>
            <marker id="splitArrowHead" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 1 1.5 L 9 5 L 1 8.5 z" fill={meta.color} />
            </marker>
            <marker id="mainArrowHead" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto">
              <path d="M 0.5 1 L 9.5 5 L 0.5 9 z" fill="#67e8f9" />
            </marker>
          </defs>

          {/* Tiefsee-Hintergrund + dezentes Kompass-Gitter */}
          <rect x="0" y="0" width="340" height="224" fill="url(#oceanBg)" />
          <circle cx={cx} cy={cy} r="96" fill="none" stroke="rgba(148, 224, 240, 0.14)" strokeDasharray="3 4" />
          <circle cx={cx} cy={cy} r="62" fill="none" stroke="rgba(148, 224, 240, 0.12)" />

          {/* Nord-Oben Kompassmarkierungen */}
          <text x={cx} y="15" textAnchor="middle" fontSize="10" fontWeight="800" fill="#94a3b8">N</text>
          <text x="328" y={cy + 4} textAnchor="middle" fontSize="10" fontWeight="800" fill="#94a3b8">{lang === 'de' ? 'O' : 'E'}</text>
          <text x={cx} y="217" textAnchor="middle" fontSize="10" fontWeight="800" fill="#94a3b8">S</text>
          <text x="12" y={cy + 4} textAnchor="middle" fontSize="10" fontWeight="800" fill="#94a3b8">W</text>

          {/* Riff-Topografie (Bathymetrie-Ringe + Riffdach) */}
          <g transform={'rotate(' + reefRot + ' ' + cx + ' ' + cy + ')'}>
            {shape === 'wall' ? (
              <>
                <ellipse cx={cx} cy={cy} rx="54" ry="30" fill="url(#reefSlope)" />
                <rect x={cx - 42} y={cy - 16} width="84" height="32" rx="16" fill="rgba(20, 184, 166, 0.35)" stroke="#facc15" strokeWidth="1.5" strokeOpacity="0.8" />
                <rect x={cx - 30} y={cy - 9} width="60" height="18" rx="9" fill="rgba(250, 204, 21, 0.32)" stroke="#fde047" strokeWidth="1" />
              </>
            ) : shape === 'channel' ? (
              <>
                <rect x={cx - 48} y={cy - 44} width="96" height="22" rx="10" fill="rgba(20, 184, 166, 0.32)" stroke="#facc15" strokeWidth="1.4" />
                <rect x={cx - 48} y={cy + 22} width="96" height="22" rx="10" fill="rgba(20, 184, 166, 0.32)" stroke="#facc15" strokeWidth="1.4" />
              </>
            ) : shape === 'wreck' ? (
              <>
                <ellipse cx={cx} cy={cy} rx="46" ry="28" fill="url(#reefSlope)" />
                <path d={'M ' + (cx - 30) + ' ' + cy + ' L ' + (cx - 18) + ' ' + (cy - 10) + ' L ' + (cx + 24) + ' ' + (cy - 10) + ' L ' + (cx + 32) + ' ' + cy + ' L ' + (cx + 24) + ' ' + (cy + 10) + ' L ' + (cx - 18) + ' ' + (cy + 10) + ' Z'} fill="rgba(250, 204, 21, 0.35)" stroke="#fde047" strokeWidth="1.6" />
              </>
            ) : (
              <>
                <ellipse cx={cx} cy={cy} rx="50" ry="38" fill="url(#reefSlope)" />
                <ellipse cx={cx} cy={cy} rx="36" ry="26" fill="rgba(20, 184, 166, 0.34)" stroke="#facc15" strokeWidth="1.5" strokeOpacity="0.85" />
                <ellipse cx={cx} cy={cy} rx="22" ry="15" fill="rgba(250, 204, 21, 0.34)" stroke="#fde047" strokeWidth="1" />
                {shape === 'canyon' && (
                  <path d={'M ' + (cx - 28) + ' ' + (cy - 4) + ' L ' + (cx - 4) + ' ' + (cy + 2) + ' L ' + (cx + 28) + ' ' + (cy - 3)} fill="none" stroke="#051724" strokeWidth="5" strokeLinecap="round" />
                )}
              </>
            )}
          </g>

          {/* Rotierende Stroemungs-Geometrie: 0° = fliesst nach Norden (von unten nach oben) */}
          <g transform={'rotate(' + Math.round(split.leeDeg) + ' ' + cx + ' ' + cy + ')'}>
            {/* Stromschatten (Lee) hinter dem Riff (oben in der rotierten Ebene) */}
            <path
              d={'M ' + (cx - 24) + ' ' + (cy - 26) + ' Q ' + cx + ' ' + (cy - 84) + ' ' + (cx + 24) + ' ' + (cy - 26) + ' Z'}
              fill="url(#leeShade)"
              stroke="rgba(125, 211, 252, 0.35)"
              strokeWidth="1"
              strokeDasharray="3 3"
            />

            {/* Hauptstroemung ankommend von unten (Luv) */}
            <line
              x1={cx}
              y1={cy + 94}
              x2={cx}
              y2={cy + 44}
              stroke="#67e8f9"
              strokeWidth="3.5"
              strokeLinecap="round"
              markerEnd="url(#mainArrowHead)"
            />

            {/* Linker Split-Ast (fliesst sauber um die linke Flanke) */}
            <path
              d={'M ' + cx + ' ' + (cy + 36) + ' C ' + (cx - 44) + ' ' + (cy + 32) + ', ' + (cx - 66) + ' ' + (cy + 4) + ', ' + (cx - 46) + ' ' + (cy - 52)}
              fill="none"
              stroke={meta.color}
              strokeWidth="2.8"
              strokeLinecap="round"
              markerEnd="url(#splitArrowHead)"
            />

            {/* Rechter Split-Ast (fliesst sauber um die rechte Flanke) */}
            <path
              d={'M ' + cx + ' ' + (cy + 36) + ' C ' + (cx + 44) + ' ' + (cy + 32) + ', ' + (cx + 66) + ' ' + (cy + 4) + ', ' + (cx + 46) + ' ' + (cy - 52)}
              fill="none"
              stroke={meta.color}
              strokeWidth="2.8"
              strokeLinecap="round"
              markerEnd="url(#splitArrowHead)"
            />

            {/* Leuchtender Split-Punkt direkt an der Luv-Riffkante */}
            <circle cx={cx} cy={cy + 36} r="8" fill="rgba(251, 191, 36, 0.28)" />
            <circle cx={cx} cy={cy + 36} r="4.5" fill="#fbbf24" stroke="#ffffff" strokeWidth="1.5" />

            {/* Einstieg (gruener Punkt an der Luv-Schulter) & Ausstieg/SMB (in Lee) */}
            <circle cx={cx - 22} cy={cy + 32} r="4" fill="#22c55e" stroke="#051724" strokeWidth="1.2" />
            <circle cx={cx} cy={cy - 56} r="4" fill="#f97316" stroke="#ffffff" strokeWidth="1.2" />
          </g>

          {/* Aufrechte Riffdach-Beschriftung in der Mitte */}
          <text x={cx} y={cy + 3} textAnchor="middle" fontSize="9.5" fontWeight="800" fill="#fef08a" stroke="#051724" strokeWidth="2.5" paintOrder="stroke">
            {site.depthKnown === false ? '–' : site.topDepthM + ' m'}
          </text>

          {/* Aufrechte Callout-Labels fuer Split-Punkt, beide Splits & Lee */}
          <text
            x={Math.max(46, Math.min(294, splitPtPos.x))}
            y={Math.max(24, Math.min(204, splitPtPos.y))}
            textAnchor="middle"
            fontSize="9.5"
            fontWeight="800"
            fill="#fde68a"
            stroke="#051724"
            strokeWidth="3"
            paintOrder="stroke"
          >
            {lang === 'de' ? 'Split-Punkt' : 'Split point'}
          </text>
          <text
            x={Math.max(44, Math.min(296, leftSplitPos.x))}
            y={Math.max(24, Math.min(204, leftSplitPos.y))}
            textAnchor="middle"
            fontSize="9.5"
            fontWeight="800"
            fill={meta.color}
            stroke="#051724"
            strokeWidth="3"
            paintOrder="stroke"
          >
            {split.leftSplitLabel}
          </text>
          <text
            x={Math.max(44, Math.min(296, rightSplitPos.x))}
            y={Math.max(24, Math.min(204, rightSplitPos.y))}
            textAnchor="middle"
            fontSize="9.5"
            fontWeight="800"
            fill={meta.color}
            stroke="#051724"
            strokeWidth="3"
            paintOrder="stroke"
          >
            {split.rightSplitLabel}
          </text>
          <text
            x={Math.max(44, Math.min(296, leePos.x))}
            y={Math.max(24, Math.min(204, leePos.y))}
            textAnchor="middle"
            fontSize="9.5"
            fontWeight="800"
            fill="#bae6fd"
            stroke="#051724"
            strokeWidth="3"
            paintOrder="stroke"
          >
            {lang === 'de' ? 'Lee · ruhig' : 'Lee · calm'}
          </text>
        </svg>
      </div>

      {/* Legende & 3-Pillen-Zusammenfassung */}
      <div className="mt-2.5 grid grid-cols-3 gap-1.5 text-center">
        <div className="rounded-xl border border-line bg-surface px-2 py-1.5">
          <div className="text-[9.5px] font-bold uppercase tracking-wider text-muted">Split 1</div>
          <div className="mt-0.5 text-xs font-bold text-ink">{split.leftSplitLabel}</div>
        </div>
        <div className="rounded-xl border border-line bg-surface px-2 py-1.5">
          <div className="text-[9.5px] font-bold uppercase tracking-wider text-muted">Split 2</div>
          <div className="mt-0.5 text-xs font-bold text-ink">{split.rightSplitLabel}</div>
        </div>
        <div className="rounded-xl border border-line bg-surface px-2 py-1.5">
          <div className="text-[9.5px] font-bold uppercase tracking-wider text-muted">
            {lang === 'de' ? 'Stromschatten' : 'Lee'}
          </div>
          <div className="mt-0.5 text-xs font-bold text-ink">{split.leeCard}</div>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[10px] text-muted">
        <span className="inline-flex items-center gap-1"><span className="size-2 rounded-full bg-[#fbbf24]" />{lang === 'de' ? 'Split-Punkt (' + split.splitPointCard + ')' : 'Split (' + split.splitPointCard + ')'}</span>
        <span className="inline-flex items-center gap-1"><span className="size-2 rounded-full bg-[#22c55e]" />{lang === 'de' ? 'Einstieg (Luv)' : 'Entry (up-current)'}</span>
        <span className="inline-flex items-center gap-1"><span className="size-2 rounded-full bg-[#f97316]" />{lang === 'de' ? 'Ausstieg / SMB (Lee)' : 'Exit / SMB (lee)'}</span>
      </div>
    </div>
  )
}
