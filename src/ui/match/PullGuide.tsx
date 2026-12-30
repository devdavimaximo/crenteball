import { t } from '@/ui/i18n';
import type { ScreenPoint } from '@/ui/match/slingControl';

/** The pull as the screen shows it: where it began, where the finger is, how far it may go. */
export interface Pull {
  readonly start: ScreenPoint;
  readonly current: ScreenPoint;
  /** 0..1. At 1 the pull has reached its limit. */
  readonly power: number;
  readonly limitPx: number;
}

/**
 * The limit of the pull, drawn around the finger.
 *
 * The ring is the same size for every ball: reaching it is all the strength he
 * has, and going past it only helps to steady the aim.
 */
export function PullGuide({ pull }: { readonly pull: Pull }) {
  const { start, current, power, limitPx } = pull;
  const dx = current.x - start.x;
  const dy = current.y - start.y;
  const length = Math.hypot(dx, dy) || 1;
  const reach = Math.min(1, limitPx / length);
  const knob = { x: start.x + dx * reach, y: start.y + dy * reach };
  const full = power >= 1;
  const tone = full ? 'text-amber-400' : 'text-relva-300';

  return (
    <svg data-pull={power.toFixed(2)} className={`pointer-events-none absolute inset-0 h-full w-full ${tone}`} aria-hidden>
      <circle
        cx={start.x}
        cy={start.y}
        r={limitPx}
        fill="none"
        stroke="currentColor"
        strokeOpacity={full ? 0.9 : 0.4}
        strokeWidth={full ? 3 : 2}
        strokeDasharray={full ? undefined : '3 9'}
        strokeLinecap="round"
      />
      <line x1={start.x} y1={start.y} x2={knob.x} y2={knob.y} stroke="currentColor" strokeWidth={5} strokeLinecap="round" strokeOpacity={0.85} />
      <circle cx={start.x} cy={start.y} r={6} fill="currentColor" />
      <circle cx={knob.x} cy={knob.y} r={15} fill="currentColor" fillOpacity={0.9} />
      <text x={start.x} y={start.y - limitPx - 12} textAnchor="middle" fill="currentColor" className="text-xs font-bold">
        {full ? t('match.pullFull') : t('match.pullPower', { n: Math.round(power * 100) })}
      </text>
    </svg>
  );
}
