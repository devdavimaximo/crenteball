import { useEffect, useRef } from 'react';

import { DEFAULT_APPEARANCE, randomAppearance } from '@/engine/domain/appearance';
import { createRng } from '@/engine/rng';
import { generateMatchMoment } from '@/engine/sim/spatialMoment';
import type { KeyMomentType } from '@/engine/sim/spatialMoment';
import { buildScene } from '@/render/buildScene';
import { TIMES_OF_DAY } from '@/render/stage/ambience';
import { frameMoment } from '@/render/stage/camera';
import type { Shot } from '@/render/stage/camera';
import { stageWaiting } from '@/render/stage/choreography';
import type { ActionName } from '@/render/stage/poses';
import { QUALITY_LEVELS } from '@/render/stage/quality';
import { StageRenderer } from '@/render/stage/StageRenderer';
import type { Figure, TopDownScene } from '@/render/topdownScene';

/**
 * Dev harness for the 3D stage, screenshotted by `npm run preview:stage`.
 *
 *   #stage&type=shot&time=night&rain=0.8&quality=high&seed=3&webgl=1
 *   #stage&lineup=kick,dive,pray&at=0.3      poses, close up, frozen in time
 */
const KITS = {
  player: { primary: '#c8102e', secondary: '#f2f2f2' },
  opponent: { primary: '#1c3f94', secondary: '#e8ecf5' },
  keeper: { primary: '#f0b429', secondary: '#7a5a12' },
};

function oneOf<T extends string>(value: string | null, options: readonly T[], fallback: T): T {
  return options.find((option) => option === value) ?? fallback;
}

/** A row of men facing the camera, each frozen in a different action. */
function lineupScene(scene: TopDownScene, actions: readonly ActionName[], time: number): TopDownScene {
  const rng = createRng(11);
  const figures = actions.map((name, i): Figure => {
    const x = ((actions.length - 1) / 2 - i) * 1.5;
    return {
      at: { x, y: 30 },
      kit: i % 3 === 2 ? KITS.opponent : KITS.player,
      appearance: randomAppearance(rng),
      shirtNumber: 7 + i,
      // Every other man turns his back, to show the number.
      face: { x: x + 0.4, y: i % 2 === 0 ? 0 : 60 },
      action: { name, time, side: 1 },
    };
  });
  return {
    ...scene,
    player: figures[0] ?? scene.player,
    teammates: figures.slice(1),
    defenders: [],
    ball: { x: 0.75, y: 29.7 },
    focus: { x: 0, y: 34 },
  };
}

export function StagePreview() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const params = new URLSearchParams(window.location.hash.replace('#stage', ''));
    const type = (params.get('type') ?? 'shot') as KeyMomentType;
    const stage = new StageRenderer({
      ambience: {
        time: oneOf(params.get('time'), TIMES_OF_DAY, 'night'),
        rain: Number(params.get('rain') ?? 0),
      },
      quality: oneOf(params.get('quality'), QUALITY_LEVELS, 'high'),
      home: KITS.player,
      away: KITS.opponent,
      boards: ['CRENTEBALL', 'FÉ · FOCO · FUTEBOL', 'CRENTEBALL', 'LIGA BRASIL'],
      forceWebGL: params.has('webgl'),
    });
    const scene = buildScene({
      moment: generateMatchMoment(type, 30, 0, createRng(Number(params.get('seed') ?? 1))),
      appearance: DEFAULT_APPEARANCE,
      kits: KITS,
      rng: createRng(7),
    });

    const { width, height } = container.getBoundingClientRect();
    const lineup = params.get('lineup')?.split(',') as ActionName[] | undefined;
    const drawn = lineup ? lineupScene(scene, lineup, Number(params.get('at') ?? 0.3)) : scene;
    const shot: Shot = lineup
      ? { position: [0, 1.7, 28.6 - lineup.length * 0.72], target: [0, 1.05, 30] }
      : frameMoment(scene.ball, scene.teammates.map((mate) => mate.at), width / height);

    let frame = 0;
    void stage.init(container, width, height, window.devicePixelRatio || 1).then((started) => {
      if (!started) return;
      let count = 0;
      let since = performance.now();
      const loop = () => {
        stage.render(lineup ? drawn : stageWaiting(drawn), shot);
        count += 1;
        // Skip the first frames: they pay for compiling every shader.
        if (count === 30) since = performance.now();
        if (count === 90) {
          container.dataset.frameMs = ((performance.now() - since) / 60).toFixed(1);
          container.dataset.ready = 'true';
        }
        frame = requestAnimationFrame(loop);
      };
      loop();
    });

    return () => {
      cancelAnimationFrame(frame);
      stage.destroy();
    };
  }, []);

  return <div ref={containerRef} data-stage className="h-full w-full" />;
}
