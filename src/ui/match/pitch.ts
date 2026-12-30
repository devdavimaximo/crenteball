/** What the match screen needs from a pitch, whichever renderer draws it. */
import type { Point } from '@/engine/domain/pitch';
import type { Ambience } from '@/render/stage/ambience';
import type { SoundCue } from '@/render/stage/cues';
import type { ActionAnimationSpec } from '@/render/topdownAnimation';
import type { Kit, TopDownScene } from '@/render/topdownScene';

/** Turns a drag across the screen, in pixels, into a unit direction on the grass. */
export type DragProjector = (dxPx: number, dyPx: number) => Point;

export interface PitchProps {
  readonly scene: TopDownScene;
  /** The action being played out, or null while waiting for the player. */
  readonly play: ActionAnimationSpec | null;
  /** The outcome is now visible: time to announce it. */
  readonly onSettled: () => void;
  /** A sound is due. Called in step with the picture. */
  readonly onCue: (cue: SoundCue) => void;
  /** Kept current by the pitch, read by the screen when a finger moves. */
  readonly projector: React.RefObject<DragProjector | null>;
  readonly ambience: Ambience;
  readonly home: Kit;
  readonly away: Kit;
  readonly boards: readonly string[];
}
