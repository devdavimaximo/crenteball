import { useEffect, useRef } from 'react';

import { dragOnPitch, topDownCamera } from '@/render/topdown';
import { sampleActionAnimation } from '@/render/topdownAnimation';
import type { PitchProps } from '@/ui/match/pitch';
import { useTopDownRenderer } from '@/ui/match/useTopDownRenderer';

/** The flat pitch: what a device gets when it cannot run the 3D stage. */
export function Pitch2D({ scene, play, onSettled, onCue, projector }: PitchProps) {
  const { containerRef, renderImperative } = useTopDownRenderer(scene);
  const latest = useRef({ scene, onSettled, onCue });

  useEffect(() => {
    latest.current = { scene, onSettled, onCue };
    projector.current = dragOnPitch(topDownCamera(scene.ball, { width: 1, height: 1 }));
  });

  useEffect(() => {
    if (!play) return;
    const startedAt = performance.now();
    let settled = false;
    if (play.outcome !== 'whiff') latest.current.onCue('kick');
    let handle = 0;

    const tick = (now: number) => {
      const { scene: base, onSettled: announce } = latest.current;
      const { ball, done, ...effects } = sampleActionAnimation(play, now - startedAt);
      const focus = {
        x: play.from.x + (ball.x - play.from.x) * 0.6,
        y: play.from.y + (ball.y - play.from.y) * 0.6,
      };
      renderImperative({ ...base, aim: null, focus, ball: { x: ball.x, y: ball.y }, ballHeight: ball.h }, effects);
      if (done && !settled) {
        settled = true;
        latest.current.onCue(play.goal ? 'roar' : play.outcome === 'complete' ? 'touch' : 'groan');
        announce();
        return;
      }
      handle = requestAnimationFrame(tick);
    };
    handle = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(handle);
  }, [play, renderImperative]);

  return <div ref={containerRef} data-pitch="2d" className="h-full w-full" />;
}
