/**
 * Turns a resolved action into something the pitch can play.
 *
 * The engine flew the ball; this only names the ending for the choreography
 * and passes the path along untouched. Presentation only: what is drawn is
 * what happened.
 */
import type { Point } from '@/engine/domain/pitch';
import type { ActionResult, Aim } from '@/engine/sim/action';
import type { FlightEnd } from '@/engine/sim/ballFlight';
import type { ActionAnimationSpec, FlightOutcome } from '@/render/topdownAnimation';

/** How far behind him a ball he missed runs on, in metres. */
const MISSED_RUN = 7;

function outcomeOf(end: FlightEnd, isShot: boolean): FlightOutcome {
  switch (end) {
    case 'goal':
    case 'saved':
    case 'post':
      return end;
    case 'defender':
      return isShot ? 'blocked' : 'intercepted';
    case 'teammate':
      return 'complete';
    case 'wide':
    case 'loose':
      return isShot ? 'off' : 'overhit';
  }
}

export function animationSpecFor(from: Point, result: ActionResult, aim: Aim): ActionAnimationSpec {
  const { flight } = result;
  if (!flight) {
    const to = { x: from.x - aim.dir.x * MISSED_RUN, y: from.y - aim.dir.y * MISSED_RUN };
    return { from, to, peakHeight: 0, outcome: 'whiff', goal: false, power: 0 };
  }

  return {
    from,
    to: { x: flight.at.x, y: flight.at.y },
    peakHeight: Math.max(...flight.points.map((point) => point.h)),
    outcome: outcomeOf(flight.end, result.kind === 'shot'),
    goal: result.goal,
    power: aim.power,
    flight,
  };
}
