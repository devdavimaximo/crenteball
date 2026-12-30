import { useEffect, useRef, useState } from 'react';

import { contactFrom, deliveredBallAt } from '@/engine/sim/strike';
import type { Contact, DeliveredBall, Delivery } from '@/engine/sim/strike';
import { t } from '@/ui/i18n';
import { contactLabel } from '@/ui/match/contactLabel';
import { drawContact, drawIncomingBall } from '@/ui/match/drawBall';

interface StrikeOverlayProps {
  readonly delivery: Delivery;
  /** Called once: with the contact, or null if the ball went by untouched. */
  readonly onStrike: (contact: Contact | null) => void;
}

interface Layout {
  readonly width: number;
  readonly height: number;
  /** Pixels per unit of the strike area. */
  readonly unit: number;
  readonly centreX: number;
  readonly centreY: number;
}

function layoutOf(element: HTMLElement): Layout {
  const { clientWidth: width, clientHeight: height } = element;
  return { width, height, unit: Math.min(width / 2, height * 0.25), centreX: width / 2, centreY: height * 0.46 };
}

/**
 * The strike: the ball comes, and he picks the spot to hit it.
 *
 * Draws on its own canvas and clock, over whichever pitch is underneath. It
 * decides nothing — it shows where the engine says the ball is and reports
 * where it was touched, judged against the last frame the player saw.
 */
export function StrikeOverlay({ delivery, onStrike }: StrikeOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const seen = useRef<DeliveredBall | null>(null);
  const struck = useRef<Contact | null>(null);
  const finished = useRef(false);
  const report = useRef(onStrike);
  const [contact, setContact] = useState<Contact | null>(null);
  const [gone, setGone] = useState(false);

  useEffect(() => {
    report.current = onStrike;
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;

    const startedAt = performance.now();
    let handle = 0;
    const tick = (now: number) => {
      const layout = layoutOf(canvas);
      const density = window.devicePixelRatio || 1;
      const width = Math.round(layout.width * density);
      const height = Math.round(layout.height * density);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      context.setTransform(density, 0, 0, density, 0, 0);
      context.clearRect(0, 0, layout.width, layout.height);

      const seconds = Math.max(0, now - startedAt) / 1000;
      const ball = struck.current ? seen.current : deliveredBallAt(delivery, seconds);
      if (!ball) {
        if (finished.current) return;
        finished.current = true;
        setGone(true);
        report.current(null);
        return;
      }

      seen.current = ball;
      const x = layout.centreX + ball.x * layout.unit;
      const y = layout.centreY - ball.y * layout.unit;
      const radius = ball.radius * layout.unit;
      // For the scripted player in scripts/play-match.mjs.
      Object.assign(canvas.dataset, { ballX: x.toFixed(1), ballY: y.toFixed(1), ballR: radius.toFixed(1) });

      drawIncomingBall(context, { x, y, radius, remaining: struck.current ? 0 : 1 - seconds / delivery.seconds });
      if (struck.current) {
        drawContact(context, { x, y, radius }, struck.current);
        return;
      }
      handle = requestAnimationFrame(tick);
    };
    handle = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(handle);
  }, [delivery, contact]);

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.stopPropagation();
    if (finished.current || !seen.current) return;

    const layout = layoutOf(e.currentTarget);
    const rect = e.currentTarget.getBoundingClientRect();
    const touch = {
      x: (e.clientX - rect.left - layout.centreX) / layout.unit,
      y: (layout.centreY - (e.clientY - rect.top)) / layout.unit,
    };
    const made = contactFrom(seen.current, touch);
    // A touch in the empty air costs only the time it took.
    if (!made) return;

    finished.current = true;
    struck.current = made;
    setContact(made);
    onStrike(made);
  };

  const done = contact !== null || gone;
  return (
    <div
      data-strike={done ? 'done' : 'live'}
      className={`absolute inset-0 transition-opacity duration-300 ${done ? 'pointer-events-none opacity-0 delay-200' : 'opacity-100'}`}
    >
      <div className="absolute inset-0 bg-noite-950/55 backdrop-blur-[2px]" />
      <canvas ref={canvasRef} onPointerDown={onPointerDown} className="absolute inset-0 h-full w-full touch-none" />
      <div className="pointer-events-none absolute inset-x-0 bottom-20 px-8 text-center">
        {contact ? (
          <p className="text-lg font-black tracking-tight text-relva-300">{contactLabel(contact)}</p>
        ) : (
          <p className="text-sm font-medium text-balance text-white/75">{t('strike.hint')}</p>
        )}
      </div>
    </div>
  );
}
