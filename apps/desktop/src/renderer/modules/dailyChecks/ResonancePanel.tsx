import type { DailyChecksResonanceDto } from '../../../shared/contracts';

const DEFAULT_SCORE_GREEN_AT_PCT = 100;

function clampScoreGreenAtPct(value: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return DEFAULT_SCORE_GREEN_AT_PCT;
  return Math.max(10, Math.min(100, Math.round(n)));
}

function scoreColor(score: number | null, greenAtPct: number, alpha = 1): string {
  if (score == null) return `hsl(0 0% 55% / ${alpha})`;
  const max = clampScoreGreenAtPct(greenAtPct);
  const scaled = Math.max(1, Math.min(100, (Math.max(0, score) / max) * 100));
  const hue = Math.round(((scaled - 1) / 99) * 120);
  return `hsl(${hue} 70% 42% / ${alpha})`;
}

function svgIdPart(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]/g, '-');
}

function radarPoint(
  score: number | null,
  index: number,
  total: number,
  cx: number,
  cy: number,
  radius: number,
): { x: number; y: number } {
  const t = Math.max(0, Math.min(100, score ?? 0)) / 100;
  const angle = -Math.PI / 2 + (index * 2 * Math.PI) / total;
  return {
    x: cx + Math.cos(angle) * radius * t,
    y: cy + Math.sin(angle) * radius * t,
  };
}

function radarPoints(
  scores: (number | null)[],
  cx: number,
  cy: number,
  radius: number,
): string {
  const n = scores.length;
  if (n === 0) return '';
  return scores
    .map((score, i) => {
      const { x, y } = radarPoint(score, i, n, cx, cy, radius);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}

function RadarChart({
  resonance,
  scoreGreenAtPct,
}: {
  resonance: DailyChecksResonanceDto;
  scoreGreenAtPct: number;
}) {
  // Extra padding so side labels (Cognitive / Creative) are not clipped.
  const size = 280;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 78;
  const labelRadius = radius + 28;
  const axes = resonance.radar;
  const n = axes.length || 1;
  const levels = [0.25, 0.5, 0.75, 1];
  const points = axes.map((axis, i) =>
    radarPoint(axis.scorePct, i, n, cx, cy, radius),
  );

  return (
    <svg
      className="daily-checks-radar"
      viewBox={`0 0 ${size} ${size}`}
      width="100%"
      role="img"
      aria-label="Daily balance radar"
    >
      <defs>
        {axes.map((axis, i) => {
          const nextIndex = (i + 1) % axes.length;
          const next = axes[nextIndex] ?? axis;
          const a = points[i] ?? { x: cx, y: cy };
          const b = points[nextIndex] ?? a;
          const gradientId = `daily-checks-radar-gradient-${svgIdPart(axis.id)}-${i}`;
          return (
            <linearGradient
              key={`radar-gradient-${axis.id}`}
              id={gradientId}
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor={scoreColor(axis.scorePct, scoreGreenAtPct)} />
              <stop offset="100%" stopColor={scoreColor(next.scorePct, scoreGreenAtPct)} />
            </linearGradient>
          );
        })}
      </defs>
      {levels.map((level) => (
        <polygon
          key={level}
          className="daily-checks-radar-grid"
          points={radarPoints(
            Array.from({ length: n }, () => level * 100),
            cx,
            cy,
            radius,
          )}
        />
      ))}
      {axes.map((axis, i) => {
        const angle = -Math.PI / 2 + (i * 2 * Math.PI) / n;
        const x = cx + Math.cos(angle) * radius;
        const y = cy + Math.sin(angle) * radius;
        const lx = cx + Math.cos(angle) * labelRadius;
        const ly = cy + Math.sin(angle) * labelRadius;
        const cos = Math.cos(angle);
        const textAnchor = cos > 0.35 ? 'start' : cos < -0.35 ? 'end' : 'middle';
        return (
          <g key={axis.id}>
            <line className="daily-checks-radar-axis" x1={cx} y1={cy} x2={x} y2={y} />
            <text
              className="daily-checks-radar-label"
              x={lx}
              y={ly}
              textAnchor={textAnchor}
              dominantBaseline="middle"
            >
              {axis.title}
            </text>
          </g>
        );
      })}
      {axes.map((axis, i) => {
        const nextIndex = (i + 1) % axes.length;
        const a = points[i] ?? { x: cx, y: cy };
        const b = points[nextIndex] ?? a;
        const gradientId = `daily-checks-radar-gradient-${svgIdPart(axis.id)}-${i}`;
        return (
          <g key={`radar-fill-${axis.id}`} className="daily-checks-radar-segment">
            <polygon
              points={`${cx.toFixed(1)},${cy.toFixed(1)} ${a.x.toFixed(1)},${a.y.toFixed(1)} ${b.x.toFixed(1)},${b.y.toFixed(1)}`}
              fill={`url(#${gradientId})`}
            />
            <line
              className="daily-checks-radar-edge"
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              stroke={`url(#${gradientId})`}
            />
          </g>
        );
      })}
      {axes.map((axis, i) => {
        const point = points[i] ?? { x: cx, y: cy };
        return (
          <circle
            key={`radar-point-${axis.id}`}
            className="daily-checks-radar-point"
            cx={point.x}
            cy={point.y}
            r={2.5}
            fill={scoreColor(axis.scorePct, scoreGreenAtPct)}
          />
        );
      })}
    </svg>
  );
}

function Sparkline({ resonance }: { resonance: DailyChecksResonanceDto }) {
  const values = resonance.history.map((p) => p.scorePct);
  const width = 280;
  const height = 56;
  const pad = 4;
  const usable = values.filter((v): v is number => v != null);
  const max = Math.max(100, ...usable, 1);
  const min = 0;
  const span = max - min || 1;
  const pts = values
    .map((v, i) => {
      if (v == null) return null;
      const x = pad + (i / Math.max(1, values.length - 1)) * (width - pad * 2);
      const y = height - pad - ((v - min) / span) * (height - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .filter(Boolean)
    .join(' ');

  const last = [...values].reverse().find((v) => v != null) ?? null;
  const first = values.find((v) => v != null) ?? null;
  const trending =
    last == null || first == null
      ? null
      : last > first + 3
        ? 'toward order'
        : last < first - 3
          ? 'toward entropy'
          : 'steady';

  return (
    <div className="daily-checks-sparkline-wrap">
      <svg
        className="daily-checks-sparkline"
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        role="img"
        aria-label="30-day score curve"
      >
        <polyline className="daily-checks-sparkline-line" points={pts} fill="none" />
      </svg>
      <p className="daily-checks-sparkline-meta">
        Last 30 days
        {trending ? ` · ${trending}` : ''}
      </p>
    </div>
  );
}

export function ResonancePanel({
  resonance,
  loading,
  scoreGreenAtPct = DEFAULT_SCORE_GREEN_AT_PCT,
  remainingActivities = [],
  remainingActionsDisabled = false,
  onRemainingActivityClick,
}: {
  resonance: DailyChecksResonanceDto | null;
  loading: boolean;
  scoreGreenAtPct?: number;
  remainingActivities?: Array<{
    id: string;
    title: string;
    description?: string;
    mirrorCategoryId?: string;
  }>;
  remainingActionsDisabled?: boolean;
  onRemainingActivityClick?: (activity: {
    id: string;
    title: string;
    description?: string;
    mirrorCategoryId?: string;
  }) => void;
}) {
  if (loading && !resonance) {
    return <p className="dash-empty">Loading resonance…</p>;
  }
  if (!resonance) {
    return (
      <p className="dash-empty">
        Select a day in the grid to open its Resonance Summary.
      </p>
    );
  }

  return (
    <div className="daily-checks-resonance-body">
      <div className="daily-checks-resonance-score">
        <span className="daily-checks-resonance-score-label">Daily score</span>
        <strong>
          {resonance.overallScorePct == null ? '—' : `${resonance.overallScorePct}%`}
        </strong>
      </div>

      <section className="daily-checks-resonance-section" aria-label="Balance radar">
        <h4>Balance</h4>
        {resonance.radar.length === 0 ? (
          <p className="page-sub">No balance categories configured.</p>
        ) : (
          <RadarChart resonance={resonance} scoreGreenAtPct={scoreGreenAtPct} />
        )}
      </section>

      {resonance.alerts.map((alert) => (
        <details key={alert.id} className="daily-checks-resonance-alert">
          <summary>
            <span className="daily-checks-resonance-alert-summary">{alert.message}</span>
            <span className="daily-checks-resonance-alert-hint">
              {alert.isActiveDay ? 'Diagnosis / recovery' : 'Diagnostic details'}
            </span>
          </summary>
          <div className="daily-checks-resonance-alert-body">
            {alert.causes && alert.causes.length > 0 ? (
              <p>
                <span className="daily-checks-resonance-alert-key">Parameter:</span>{' '}
                <strong>[{alert.causes.join(' // ')}]</strong>
              </p>
            ) : null}
            <p>
              <span className="daily-checks-resonance-alert-key">Status:</span> Unresolved for 3
              consecutive recorded days ending on this date.
            </p>
            {alert.detail ? <p>{alert.detail}</p> : null}
          </div>
        </details>
      ))}

      <section className="daily-checks-resonance-section" aria-label="Historical curve">
        <h4>Score curve</h4>
        <Sparkline resonance={resonance} />
      </section>

      <section
        className="daily-checks-resonance-section daily-checks-remaining"
        aria-label="Remaining Global activities"
      >
        <div className="daily-checks-remaining-heading">
          <h4>Remaining</h4>
          <span>{remainingActivities.length}</span>
        </div>
        {remainingActivities.length > 0 ? (
          <div className="daily-checks-remaining-cloud">
            {remainingActivities.map((activity) => (
              <button
                type="button"
                key={activity.id}
                className={`daily-checks-remaining-pill${activity.mirrorCategoryId ? ' is-mirror' : ''}`}
                disabled={remainingActionsDisabled}
                title={
                  activity.description?.trim()
                    ? `${activity.title}: ${activity.description.trim()} — ${
                        activity.mirrorCategoryId
                          ? 'open linked category'
                          : 'click to mark done'
                      }`
                    : `${activity.title} — ${
                        activity.mirrorCategoryId
                          ? 'open linked category'
                          : 'click to mark done'
                      }`
                }
                onClick={() => onRemainingActivityClick?.(activity)}
              >
                {activity.title}
              </button>
            ))}
          </div>
        ) : (
          <p className="daily-checks-remaining-complete">All Global activities are done.</p>
        )}
      </section>
    </div>
  );
}
