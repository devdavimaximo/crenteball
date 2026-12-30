/** When each sound of a play is due. Pure, so sound and picture cannot drift. */
import type { Play } from './choreography';

export type SoundCue = 'kick' | 'touch' | 'net' | 'post' | 'roar' | 'groan';

export function cuesOf(play: Play): { readonly at: number; readonly cue: SoundCue }[] {
  const cues: { at: number; cue: SoundCue }[] = [];
  for (const { strikeMs, arriveMs, spec } of play.legs) {
    if (spec.outcome !== 'whiff') cues.push({ at: strikeMs, cue: 'kick' });
    switch (spec.outcome) {
      case 'goal':
        cues.push({ at: arriveMs, cue: 'net' }, { at: arriveMs + 60, cue: 'roar' });
        break;
      case 'post':
        cues.push({ at: arriveMs, cue: 'post' }, { at: arriveMs + 120, cue: 'groan' });
        break;
      case 'saved':
        cues.push({ at: arriveMs, cue: 'touch' }, { at: arriveMs + 120, cue: 'groan' });
        break;
      case 'complete':
        cues.push({ at: arriveMs, cue: 'touch' });
        break;
      case 'off':
      case 'blocked':
      case 'intercepted':
      case 'overhit':
      case 'whiff':
        cues.push({ at: arriveMs + 80, cue: 'groan' });
        break;
    }
  }
  return cues;
}

/** The cues that fall due after `from` and up to `to`, so none plays twice. */
export function cuesBetween(play: Play, from: number, to: number): SoundCue[] {
  return cuesOf(play)
    .filter(({ at }) => at > from && at <= to)
    .map(({ cue }) => cue);
}
