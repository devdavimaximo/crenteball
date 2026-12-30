import { useEffect, useMemo, useRef, useState } from 'react';

import { BRASIL_NAMES, LIGA_BRASIL, findClub } from '@/content';
import type { ClubData } from '@/content';
import type { GameState } from '@/engine/domain/state';
import { createRng, deriveSeed } from '@/engine/rng';
import { classifyAction, missedBall, resolveAction } from '@/engine/sim/action';
import type { ActionResult, Aim } from '@/engine/sim/action';
import { rollDelivery } from '@/engine/sim/strike';
import type { Contact, Delivery } from '@/engine/sim/strike';
import { actionRngFor, deliveryRngFor, matchdayResult, prepareMatchday } from '@/engine/systems/matchday';
import { MATCH_MINUTES, finalScore, pressureFor, scoreAt } from '@/engine/systems/playerMatch';
import { matchPerformance } from '@/engine/systems/rating';
import type { RatedShot } from '@/engine/systems/rating';
import { GAME_NAME } from '@/engine/meta';
import { buildScene } from '@/render/buildScene';
import { ambienceFor } from '@/render/stage/ambience';
import type { ActionAnimationSpec } from '@/render/topdownAnimation';
import type { AimIndicator } from '@/render/topdownScene';
import { t } from '@/ui/i18n';
import type { TranslationKey } from '@/ui/i18n';
import { animationSpecFor } from '@/ui/match/animationSpec';
import { matchKits } from '@/ui/match/kits';
import { MatchHud, MuteButton } from '@/ui/match/MatchHud';
import { MatchPitch } from '@/ui/match/MatchPitch';
import type { DragProjector } from '@/ui/match/pitch';
import { PullGuide } from '@/ui/match/PullGuide';
import type { Pull } from '@/ui/match/PullGuide';
import { defaultSlingConfig, previewSling, readSling } from '@/ui/match/slingControl';
import type { ScreenPoint } from '@/ui/match/slingControl';
import { StrikeOverlay } from '@/ui/match/StrikeOverlay';
import { useStadiumSound } from '@/ui/match/useStadiumSound';
import { useCareerStore } from '@/ui/stores/careerStore';

/**
 * His fixture of the week, played top-down through its key moments.
 *
 * Everything about *this* match — who he faces, how strong they are, which
 * keeper is in the way, how steady he feels — comes from the career through
 * `prepareMatchday`. The screen decides nothing: it reads a drag for the aim and
 * a tap for the strike, plays the flight the engine returned, and at full time hands one
 * `PlayedMatch` back to the save.
 *
 * The engine plans the fixture up front — his moments, and when the other
 * twenty-one players score — so the scoreline is never rigged around his
 * performance.
 */

/** A club that is not in the content file cannot be rendered; nor can it be reached. */
function kitOf(club: ClubData | undefined, fallback: { primary: string; secondary: string }) {
  return club ? { primary: club.colours.primary, secondary: club.colours.secondary } : fallback;
}

type Phase = 'intro' | 'aiming' | 'striking' | 'outcome' | 'fulltime';

/** The aim is settled and the ball is on its way: all that is left is to hit it. */
interface Strike {
  readonly aim: Aim;
  readonly delivery: Delivery;
}

/** Maps an action outcome to the banner shown after it settles. */
function outcomeLabel(result: ActionResult): TranslationKey {
  if (!result.flight) return 'match.outcome.whiff';
  if (result.goal) return result.scoredByPlayer ? 'shot.outcome.goal' : 'match.outcome.assist';
  if (result.kind === 'shot') {
    const map = {
      saved: 'shot.outcome.saved',
      post: 'shot.outcome.post',
      'off-target': 'shot.outcome.offTarget',
      blocked: 'shot.outcome.blocked',
      goal: 'shot.outcome.goal',
    } as const;
    return map[result.shot?.outcome ?? 'saved'];
  }
  if (result.pass?.outcome === 'intercepted') return 'match.outcome.passFail';
  if (result.pass?.outcome === 'overhit') return 'match.outcome.overhit';
  return result.kind === 'cross' ? 'match.outcome.cross' : 'match.outcome.pass';
}

/** A resolved action, as the rating sees it. Assists count like goals; giving the ball away stings. */
function ratedShotFor(result: ActionResult): RatedShot | null {
  if (result.kind === 'shot' && result.shot) {
    return { outcome: result.shot.outcome, quality: result.quality };
  }
  if (result.goal) return { outcome: 'goal', quality: result.quality };
  if (!result.flight || result.pass?.outcome === 'intercepted') return { outcome: 'blocked', quality: 0.35 };
  return null;
}

/** Nothing to play: between seasons, or on a week with no fixture. */
function NoFixture() {
  return (
    <main className="flex h-full flex-col items-center justify-center gap-5 bg-noite-950 px-8 text-center">
      <p className="text-sm text-white/60">{t('match.noFixture')}</p>
      <a
        href="#"
        className="min-h-12 rounded-full bg-white/8 px-7 text-sm font-semibold leading-12 text-white/85 ring-1 ring-white/10"
      >
        {t('match.backHome')}
      </a>
    </main>
  );
}

export function TopDownMatch({ state }: { state: GameState }) {
  const matchday = useMemo(() => prepareMatchday(state, LIGA_BRASIL, BRASIL_NAMES), [state]);

  if (!matchday) return <NoFixture />;
  return <Fixture state={state} matchday={matchday} />;
}

function Fixture({
  state,
  matchday,
}: {
  readonly state: GameState;
  readonly matchday: NonNullable<ReturnType<typeof prepareMatchday>>;
}) {
  const playedMatch = useCareerStore((store) => store.playedMatch);

  const plan = matchday.plan;
  const own = findClub(LIGA_BRASIL, matchday.clubId);
  const opponent = findClub(LIGA_BRASIL, matchday.opponentClubId);

  const { isHome } = matchday;
  const { kits, home, away } = useMemo(() => {
    const ownKit = kitOf(own, { primary: '#1b2438', secondary: '#7ddba4' });
    const theirKit = kitOf(opponent, { primary: '#1c2431', secondary: '#39445a' });
    const worn = isHome ? matchKits(ownKit, theirKit) : matchKits(theirKit, ownKit);
    return {
      home: worn.home,
      away: worn.away,
      kits: {
        player: isHome ? worn.home : worn.away,
        opponent: isHome ? worn.away : worn.home,
        keeper: worn.keeper,
      },
    };
  }, [own, opponent, isHome]);

  const ambience = useMemo(
    () => ambienceFor(createRng(deriveSeed(state.seed, 'ambience', state.clock.season, matchday.round))),
    [state.seed, state.clock.season, matchday.round],
  );
  const { soundRef, muted, toggleMuted } = useStadiumSound(ambience.rain);
  const boards = useMemo(
    () => [GAME_NAME, t('match.board.motto'), own?.name ?? GAME_NAME, LIGA_BRASIL.name].map((s) => s.toUpperCase()),
    [own],
  );

  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState<Phase>('intro');
  const [history, setHistory] = useState<RatedShot[]>([]);
  const [playerGoalMinutes, setPlayerGoalMinutes] = useState<number[]>([]);
  const [assists, setAssists] = useState(0);
  const [result, setResult] = useState<ActionResult | null>(null);
  const [aim, setAim] = useState<AimIndicator | null>(null);
  const [pull, setPull] = useState<Pull | null>(null);
  const [strike, setStrike] = useState<Strike | null>(null);

  const dragStart = useRef<ScreenPoint | null>(null);
  const [play, setPlay] = useState<ActionAnimationSpec | null>(null);
  const pitchRef = useRef<HTMLDivElement>(null);
  const projector = useRef<DragProjector | null>(null);
  const recorded = useRef(false);

  const moment = plan.moments[Math.min(index, plan.moments.length - 1)]!;
  const stats = matchPerformance(history);
  const minute = phase === 'fulltime' ? MATCH_MINUTES : moment.minute;
  const score = scoreAt(plan, playerGoalMinutes, minute);
  const pressure = pressureFor(plan, playerGoalMinutes, moment);

  const scene = useMemo(
    () =>
      buildScene({
        moment,
        appearance: state.player.appearance,
        kits,
        rng: createRng(deriveSeed(state.seed, 'scene', matchday.round, index)),
        aim: play ? null : aim,
      }),
    [moment, index, play, aim, kits, state.player.appearance, state.seed, matchday.round],
  );

  const slingConfig = () =>
    defaultSlingConfig({
      width: pitchRef.current?.clientWidth ?? 390,
      height: pitchRef.current?.clientHeight ?? 780,
    });
  const localPoint = (e: React.PointerEvent): ScreenPoint => {
    const rect = pitchRef.current?.getBoundingClientRect();
    return { x: e.clientX - (rect?.left ?? 0), y: e.clientY - (rect?.top ?? 0) };
  };

  const advance = () => {
    setResult(null);
    setPlay(null);
    setStrike(null);
    if (index + 1 >= plan.moments.length) {
      setPhase('fulltime');
      return;
    }
    setIndex((i) => i + 1);
    setPhase('intro');
  };

  // The scoreboard waits for the ball: counting the goal on release would give
  // the ending away before the keeper has even moved.
  const announce = () => {
    if (!result) return;
    const rated = ratedShotFor(result);
    if (rated) setHistory((h) => [...h, rated]);
    if (result.goal) setPlayerGoalMinutes((m) => [...m, moment.minute].sort((a, b) => a - b));
    if (result.goal && !result.scoredByPlayer) setAssists((a) => a + 1);
    setPhase('outcome');
  };

  const onPointerDown = (e: React.PointerEvent) => {
    soundRef.current?.wake();
    if (phase === 'intro') {
      soundRef.current?.whistle(1);
      setPhase('aiming');
      return;
    }
    if (phase === 'outcome') {
      advance();
      return;
    }
    if (phase !== 'aiming' || play) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStart.current = localPoint(e);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (phase !== 'aiming' || !dragStart.current || play || !projector.current) return;
    const current = localPoint(e);
    const config = slingConfig();
    const reading = previewSling(dragStart.current, current, projector.current, config);
    const kind = classifyAction(moment, { dir: reading.dir, power: reading.power });
    setAim({ dir: reading.dir, power: reading.power, kind });
    setPull({ start: dragStart.current, current, power: reading.power, limitPx: config.maxDragPx });
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const start = dragStart.current;
    dragStart.current = null;
    setPull(null);
    if (phase !== 'aiming' || !start || play || !projector.current) return;

    const reading = readSling(start, localPoint(e), projector.current, slingConfig());
    if (!reading) {
      setAim(null);
      return;
    }

    // The aim stays painted on the grass: from here on, nothing can change it.
    const settled: Aim = { dir: reading.dir, power: reading.power };
    setAim({ ...settled, kind: classifyAction(moment, settled) });
    setStrike({
      aim: settled,
      delivery: rollDelivery(pressure, matchday.skills.composure, deliveryRngFor(state, matchday.round, index)),
    });
    setPhase('striking');
  };

  const onStrike = (contact: Contact | null) => {
    if (!strike) return;
    const outcome = contact
      ? resolveAction(moment, strike.aim, contact, matchday.skills, actionRngFor(state, matchday.round, index))
      : missedBall(moment, strike.aim);
    setAim(null);
    setResult(outcome);
    setPlay(animationSpecFor(moment.ball, outcome, strike.aim));
  };

  const full = finalScore(plan, playerGoalMinutes);
  const verdict =
    full.team > full.opponent ? 'match.won' : full.team === full.opponent ? 'match.drew' : 'match.lost';

  // The result is written the moment the whistle goes, not when he taps the
  // way out: a career game that loses a match to a closed tab is a career game
  // nobody trusts. The ref makes it once — the store hands back a new state,
  // which renders this screen again.
  useEffect(() => {
    if (phase !== 'fulltime' || recorded.current) return;
    recorded.current = true;
    soundRef.current?.whistle(3);

    void playedMatch(
      matchdayResult(matchday, {
        playerGoalMinutes,
        assists,
        rating: stats.rating,
      }),
    );
  }, [phase, playedMatch, matchday, playerGoalMinutes, assists, stats.rating, soundRef]);

  const homeShort = matchday.isHome ? own?.shortName : opponent?.shortName;
  const awayShort = matchday.isHome ? opponent?.shortName : own?.shortName;

  return (
    <main className="relative h-full touch-none select-none bg-noite-950">
      <div
        ref={pitchRef}
        className="h-full w-full"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <MatchPitch
          scene={scene}
          play={play}
          onSettled={announce}
          onCue={(cue) => soundRef.current?.play(cue, isHome ? 1 : 0.3)}
          projector={projector}
          ambience={ambience}
          home={home}
          away={away}
          boards={boards}
        />
      </div>

      {pull && <PullGuide pull={pull} />}
      {strike && <StrikeOverlay key={moment.id} delivery={strike.delivery} onStrike={onStrike} />}

      <MatchHud
        homeShort={homeShort ?? matchday.clubId}
        awayShort={awayShort ?? matchday.opponentClubId}
        homeGoals={matchday.isHome ? score.team : score.opponent}
        awayGoals={matchday.isHome ? score.opponent : score.team}
        minute={minute}
        energy={state.player.condition.energy}
        rating={stats.rating}
      />

      {/* Moment card / outcome / hint. */}
      <div className="pointer-events-none absolute inset-x-0 bottom-24 px-6 text-center">
        {phase === 'intro' && (
          <div className="mx-auto max-w-xs rounded-panel bg-noite-950/70 px-6 py-5 ring-1 ring-white/10 backdrop-blur-md">
            <p className="eyebrow text-relva-300">
              {t('match.momentOf', { n: index + 1, total: plan.moments.length })}
            </p>
            <p className="mt-2.5 text-verdict text-white">
              {t(`match.moment.${moment.type}` as TranslationKey)}
            </p>
            <p className="mt-3 text-xs font-medium text-white/45">{t('match.tapToContinue')}</p>
          </div>
        )}

        {phase === 'aiming' && !aim && !play && (
          <p className="text-sm font-medium text-white/55 drop-shadow">{t('match.pull')}</p>
        )}

        {phase === 'outcome' && result && (
          <>
            <p
              className={`text-verdict drop-shadow-lg ${
                result.goal ? 'text-relva-300' : 'text-white'
              }`}
            >
              {t(outcomeLabel(result))}
            </p>
            <p className="mt-2 text-xs font-medium text-white/45">{t('match.tapToContinue')}</p>
          </>
        )}
      </div>

      <MuteButton muted={muted} onToggle={toggleMuted} />

      {phase === 'fulltime' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-5 bg-noite-950/88 px-8 text-center backdrop-blur-md">
          <p className="eyebrow text-relva-300">{t('match.fullTime')}</p>
          <div>
            <p className="numeric text-6xl font-black tracking-tighter text-white">
              {matchday.isHome ? full.team : full.opponent}
              <span className="px-2 font-normal text-white/25">–</span>
              {matchday.isHome ? full.opponent : full.team}
            </p>
            <p className="mt-2 text-sm font-bold tracking-[0.06em] text-white/60">
              {homeShort} <span className="text-white/25">·</span> {awayShort}
            </p>
          </div>
          <p
            className={`text-lg font-black tracking-tight ${
              verdict === 'match.won'
                ? 'text-relva-300'
                : verdict === 'match.lost'
                  ? 'text-white/50'
                  : 'text-white/75'
            }`}
          >
            {t(verdict)}
          </p>

          <dl className="mt-1 grid w-full max-w-xs grid-cols-4 gap-px overflow-hidden rounded-panel bg-white/10 text-white ring-1 ring-white/10">
            {[
              [t('match.yourRating'), stats.rating.toFixed(1)],
              [t('match.yourGoals'), String(stats.goals)],
              [t('match.assists'), String(assists)],
              [t('match.shots'), String(stats.shots)],
            ].map(([label, value]) => (
              <div key={label} className="bg-noite-950 px-1.5 py-3.5">
                <dt className="eyebrow text-[0.55rem] text-white/40">{label}</dt>
                <dd className="numeric mt-1.5 text-xl font-black">{value}</dd>
              </div>
            ))}
          </dl>

          <a
            href="#"
            className="mt-2 min-h-12 rounded-full bg-relva-500 px-8 text-sm font-bold leading-12 tracking-tight text-white transition-transform active:scale-95"
          >
            {t('match.backHome')}
          </a>
        </div>
      )}
    </main>
  );
}
