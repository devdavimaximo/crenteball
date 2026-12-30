import { useEffect, useMemo, useRef, useState } from 'react';

import { edgeMarkers, frameMoment, screenToPitchDirection } from '@/render/stage/camera';
import type { EdgeMarker, Shot } from '@/render/stage/camera';
import { planPlay, stagePlay, stageWaiting } from '@/render/stage/choreography';
import type { Play } from '@/render/stage/choreography';
import { cuesBetween } from '@/render/stage/cues';
import type { SoundCue } from '@/render/stage/cues';
import { FrameGovernor } from '@/render/stage/governor';
import { lowerQuality } from '@/render/stage/quality';
import type { QualityLevel } from '@/render/stage/quality';
import { StageRenderer } from '@/render/stage/StageRenderer';
import type { TopDownScene } from '@/render/topdownScene';
import { t } from '@/ui/i18n';
import type { PitchProps } from '@/ui/match/pitch';
import { detectQuality, rememberQuality } from '@/ui/match/qualityPreference';

/** Frames drawn behind the curtain, while the GPU compiles its shaders. */
const FRAMES_BEFORE_REVEAL = 4;

/** The tap was the strike, so the swing is already well under way when it shows. */
const SWING_UNDER_WAY_MS = 190;

interface Current {
  readonly scene: TopDownScene;
  readonly play: Play | null;
  readonly shot: Shot | null;
  readonly onSettled: () => void;
  readonly onCue: (cue: SoundCue) => void;
}

/**
 * The 3D stage, on its own clock.
 *
 * React hands over what is true now; a requestAnimationFrame loop outside
 * React draws it, so a frame never waits on a render.
 */
export function Pitch3D(props: PitchProps & { readonly onUnavailable: () => void }) {
  const { scene, play: spec, onSettled, onCue, projector, ambience, home, away, boards, onUnavailable } = props;
  const containerRef = useRef<HTMLDivElement>(null);
  const [quality, setQuality] = useState<QualityLevel | null>(null);
  const [ready, setReady] = useState(false);
  const [aspect, setAspect] = useState(0.5);

  const { ball, teammates } = scene;
  const mates = useMemo(() => teammates.map((mate) => mate.at), [teammates]);
  // Scenes are rebuilt on every finger move, so key the camera on the moment.
  const momentKey = JSON.stringify([ball, mates]);
  const shot = useMemo(
    () => frameMoment(ball, mates, aspect),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- momentKey stands for ball and mates
    [momentKey, aspect],
  );
  const markers = useMemo(() => edgeMarkers(mates, shot, aspect), [mates, shot, aspect]);
  const play = useMemo(
    () => (spec ? planPlay(scene, spec) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a play is staged from the scene it began in
    [spec],
  );

  const current = useRef<Current>({ scene, play, shot, onSettled, onCue });
  useEffect(() => {
    current.current = { scene, play, shot, onSettled, onCue };
    projector.current = (dx, dy) => screenToPitchDirection(dx, dy, shot);
  });

  useEffect(() => {
    void detectQuality().then(setQuality);
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !quality) return;

    const stage = new StageRenderer({ ambience, quality, home, away, boards });
    const governor = new FrameGovernor();
    let handle = 0;
    let frames = 0;
    let last = performance.now();
    let playing: Play | null = null;
    let playStartedAt = 0;
    let announced = false;
    let heardUntil = 0;
    let tooSlow = false;

    const loop = (now: number) => {
      const { scene: base, play: active, shot: framing, onSettled: announce, onCue: sound } = current.current;
      if (active !== playing) {
        playing = active;
        playStartedAt = now - SWING_UNDER_WAY_MS;
        announced = false;
        heardUntil = 0;
      }

      if (framing && active) {
        const elapsed = now - playStartedAt;
        const staged = stagePlay(base, active, elapsed, framing);
        for (const cue of cuesBetween(active, heardUntil, elapsed)) sound(cue);
        heardUntil = elapsed;
        stage.render(staged.scene, staged.shot, staged.effects);
        if (staged.settled && !announced) {
          announced = true;
          announce();
        }
      } else if (framing) {
        stage.render(stageWaiting(base), framing);
      }

      frames += 1;
      if (frames === FRAMES_BEFORE_REVEAL) setReady(true);
      tooSlow = governor.push(now - last) || tooSlow;
      last = now;

      // Never rebuild the stage with the ball in the air.
      const lower = tooSlow && !active ? lowerQuality(quality) : null;
      if (lower) {
        rememberQuality(lower);
        setReady(false);
        setQuality(lower);
        return;
      }
      handle = requestAnimationFrame(loop);
    };

    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const { width, height } = entry.contentRect;
      if (width === 0 || height === 0) return;
      setAspect(width / height);
      stage.resize(width, height);
    });

    const { width, height } = container.getBoundingClientRect();
    stage
      .init(container, width, height, window.devicePixelRatio || 1)
      .then((started) => {
        if (!started) return;
        observer.observe(container);
        handle = requestAnimationFrame(loop);
      })
      .catch((error: unknown) => {
        console.error('3D stage unavailable, falling back to the flat pitch', error);
        onUnavailable();
      });

    return () => {
      cancelAnimationFrame(handle);
      observer.disconnect();
      stage.destroy();
    };
  }, [quality, ambience, home, away, boards, onUnavailable]);

  return (
    <div className="relative h-full w-full">
      <div ref={containerRef} data-pitch="3d" data-ready={ready} data-quality={quality} className="h-full w-full" />
      {ready && !spec && markers.map((marker, i) => <MateMarker key={i} marker={marker} colour={home.primary} />)}
      <div
        className={`pointer-events-none absolute inset-0 flex items-center justify-center bg-noite-950 transition-opacity duration-700 ${ready ? 'opacity-0' : 'opacity-100'}`}
      >
        <p className="eyebrow animate-pulse text-relva-300">{t('match.enteringPitch')}</p>
      </div>
    </div>
  );
}

/** Points at a team-mate the frame could not fit. */
function MateMarker({ marker, colour }: { readonly marker: EdgeMarker; readonly colour: string }) {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute flex size-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full ring-2 ring-white/70"
      style={{ left: `${String(marker.x * 100)}%`, top: `${String(marker.y * 100)}%`, backgroundColor: colour }}
    >
      <span className="text-sm font-black text-white" style={{ transform: `rotate(${String(marker.angle)}rad)` }}>
        ➤
      </span>
    </div>
  );
}
