import { LIGA_BRASIL, findClub, findLeague } from '@/content';
import { STRENGTH } from '@/engine/domain/attributes';
import type { GameState } from '@/engine/domain/state';
import { matchInRound, nextFixture, seasonRounds } from '@/engine/systems/playerSeason';
import { topSpeed } from '@/engine/sim/strike';
import { trainingCost, trainingRefusal } from '@/engine/systems/training';
import { AthletePortrait } from '@/ui/components/AthletePortrait';
import { formatMoney, t } from '@/ui/i18n';
import type { TranslationKey } from '@/ui/i18n';
import { useCareerStore } from '@/ui/stores/careerStore';

/**
 * Where a loaded career lands, and where its week turns.
 *
 * The one screen that owns the loop: play the round, then move the week on.
 * Strength training sits beside them, paid from the same energy; the post-match
 * devotional (M4.7) will slot in between those two steps, which is exactly why the match screen does not advance the clock
 * itself — it would have to give the job back.
 *
 * Still not the career hub: the table, the season's numbers and the history
 * are read from the engine already and have nowhere to be shown yet.
 */

interface FactProps {
  readonly label: string;
  readonly value: string;
}

function Fact({ label, value }: FactProps) {
  return (
    <div className="bg-noite-950 px-3 py-3.5">
      <dt className="eyebrow text-[0.55rem] text-white/40">{label}</dt>
      <dd className="numeric mt-1.5 text-base font-black text-white">{value}</dd>
    </div>
  );
}

/** A 0..100 condition stat, as a labelled bar — energy, morale, form. */
function Meter({ label, value }: { readonly label: string; readonly value: number }) {
  const tone = value > 66 ? 'bg-relva-500' : value > 33 ? 'bg-amber-500' : 'bg-red-500';

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between">
        <span className="eyebrow text-[0.55rem] text-white/40">{label}</span>
        <span className="numeric text-xs font-bold text-white/70">{Math.round(value)}</span>
      </div>
      <div className="h-1 overflow-hidden rounded-full bg-white/12">
        <div className={`h-full rounded-full ${tone}`} style={{ width: `${String(value)}%` }} />
      </div>
    </div>
  );
}

/** What this week asks of him: play it, move past it, or close the season. */
function Week({ state }: { state: GameState }) {
  const advanceWeek = useCareerStore((store) => store.advanceWeek);
  const endSeason = useCareerStore((store) => store.endSeason);

  const fixture = nextFixture(state, LIGA_BRASIL);
  const played = matchInRound(state, state.clock.week);

  if (!fixture) {
    return (
      <div className="w-full text-center">
        <p className="text-sm font-semibold text-white">
          {t('career.seasonOver', { season: state.clock.season })}
        </p>
        <p className="mt-1.5 text-xs text-white/40">
          {t('career.seasonOverHint', { rounds: seasonRounds(LIGA_BRASIL) })}
        </p>
        <button
          type="button"
          onClick={() => void endSeason()}
          className="mt-4 min-h-13 w-full rounded-full bg-relva-500 px-8 text-sm font-bold tracking-tight text-white transition-transform active:scale-95"
        >
          {t('career.endSeason')}
        </button>
      </div>
    );
  }

  const opponent = findClub(LIGA_BRASIL, fixture.opponentClubId);
  const opponentName = opponent?.name ?? fixture.opponentClubId;

  return (
    <div className="w-full text-center">
      <p className="eyebrow text-white/40">{t('career.round', { round: fixture.round })}</p>
      <p className="mt-1.5 text-sm font-semibold text-white">
        {t(fixture.isHome ? 'career.fixtureHome' : 'career.fixtureAway', { club: opponentName })}
      </p>

      {played ? (
        <>
          <p className="mt-3 text-xs font-semibold text-relva-300">{t('career.matchPlayed')}</p>
          <p className="numeric mt-1 text-sm text-white/55">
            {t('career.yourResult', {
              own: fixture.isHome ? played.homeGoals : played.awayGoals,
              theirs: fixture.isHome ? played.awayGoals : played.homeGoals,
              rating: played.rating.toFixed(1),
            })}
          </p>
          <button
            type="button"
            onClick={() => void advanceWeek()}
            className="mt-4 min-h-13 w-full rounded-full bg-relva-500 px-8 text-sm font-bold tracking-tight text-white transition-transform active:scale-95"
          >
            {t('career.advanceWeek')}
          </button>
        </>
      ) : (
        <a
          href="#partida"
          className="mt-4 flex min-h-13 items-center justify-center rounded-full bg-relva-500 px-8 text-sm font-bold tracking-tight text-white transition-transform active:scale-95"
        >
          {t('career.playMatch')}
        </a>
      )}
    </div>
  );
}

const KMH_PER_MS = 3.6;

/** Strength: what a full pull is worth, and what one more session costs. */
function StrengthTraining({ state }: { readonly state: GameState }) {
  const trainStrength = useCareerStore((store) => store.trainStrength);
  const strength = state.player.attributes[STRENGTH];
  const refusal = trainingRefusal(state);

  return (
    <section className="flex w-full flex-col gap-3 rounded-panel bg-white/3 px-4 py-4 ring-1 ring-white/10">
      <div className="flex items-baseline justify-between">
        <h2 className="eyebrow text-relva-300">{t('training.title')}</h2>
        <span className="numeric text-2xl font-black text-white">{strength}</span>
      </div>
      <div className="h-1 overflow-hidden rounded-full bg-white/12">
        <div className="h-full rounded-full bg-relva-500" style={{ width: `${String(strength)}%` }} />
      </div>
      <p className="text-sm font-semibold text-white">
        {t('training.topSpeed', { speed: Math.round(topSpeed(strength) * KMH_PER_MS) })}
      </p>
      <p className="text-xs leading-relaxed text-white/45">{t('training.hint')}</p>
      <button
        type="button"
        disabled={refusal !== null}
        onClick={() => void trainStrength()}
        className="min-h-12 rounded-full bg-white/10 px-6 text-sm font-bold text-white ring-1 ring-white/15 transition-transform active:scale-95 disabled:text-white/35 disabled:ring-white/5"
      >
        {refusal === 'at-peak'
          ? t('training.atPeak')
          : refusal === 'too-tired'
            ? t('training.tooTired')
            : t('training.train', { cost: trainingCost(strength) })}
      </button>
    </section>
  );
}

export function CareerHome({ state }: { state: GameState }) {
  const discard = useCareerStore((store) => store.discard);

  const league = findLeague(state.contract.leagueId);
  const club = league ? findClub(league, state.contract.clubId) : undefined;

  const kit = club
    ? { primary: club.colours.primary, secondary: club.colours.secondary }
    : { primary: '#1b2438', secondary: '#7ddba4' };

  const confirmDiscard = () => {
    if (window.confirm(t('career.discardConfirm'))) void discard();
  };

  return (
    <main className="h-full overflow-y-auto bg-noite-900">
      <div className="mx-auto flex max-w-md flex-col items-center gap-5 px-5 py-8">
        <div className="text-center">
          <p className="eyebrow text-relva-300">
            {t('career.season', { season: state.clock.season, week: state.clock.week })}
          </p>
          <h1 className="mt-2 text-3xl font-black tracking-tighter text-white">
            {t('career.greeting', { name: state.player.name })}
          </h1>
          <p className="mt-1.5 text-sm text-white/55">
            {t('career.at', {
              position: t(`position.${state.player.position}` as TranslationKey),
              club: club?.name ?? state.contract.clubId,
            })}
          </p>
        </div>

        <AthletePortrait appearance={state.player.appearance} kit={kit} size={220} />

        <div className="grid w-full grid-cols-3 gap-4 rounded-panel bg-white/3 px-4 py-4 ring-1 ring-white/10">
          <Meter label={t('career.energy')} value={state.player.condition.energy} />
          <Meter label={t('career.morale')} value={state.player.condition.morale} />
          <Meter label={t('career.form')} value={state.player.condition.form} />
        </div>

        <StrengthTraining state={state} />

        <dl className="grid w-full grid-cols-2 gap-px overflow-hidden rounded-panel bg-white/10 ring-1 ring-white/10">
          <Fact label={t('career.wage')} value={formatMoney(state.contract.weeklyWage)} />
          <Fact label={t('career.balance')} value={formatMoney(state.finances.balance)} />
        </dl>

        <p className="text-xs text-white/35">
          {t('career.contractUntil', { season: state.contract.untilSeason })}
        </p>

        <div className="flex w-full flex-col gap-2.5">
          <Week state={state} />
          <button
            type="button"
            onClick={confirmDiscard}
            className="min-h-11 rounded-full text-xs font-semibold text-white/35 transition-transform active:scale-95"
          >
            {t('career.discard')}
          </button>
        </div>
      </div>
    </main>
  );
}
