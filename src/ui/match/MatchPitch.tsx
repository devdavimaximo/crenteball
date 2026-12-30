import { Suspense, lazy, useCallback, useState } from 'react';

import type { PitchProps } from '@/ui/match/pitch';

// Both renderers are heavy and only one is ever used, so neither belongs in
// the bundle that opens the game.
const Pitch3D = lazy(() => import('@/ui/match/Pitch3D').then((m) => ({ default: m.Pitch3D })));
const Pitch2D = lazy(() => import('@/ui/match/Pitch2D').then((m) => ({ default: m.Pitch2D })));

/** The pitch, in 3D wherever the device allows and flat everywhere else. */
export function MatchPitch(props: PitchProps) {
  const [flat, setFlat] = useState(() => /[#&]2d\b/.test(window.location.hash));
  const onUnavailable = useCallback(() => setFlat(true), []);

  return (
    <Suspense fallback={<div className="h-full w-full bg-noite-950" />}>
      {flat ? <Pitch2D {...props} /> : <Pitch3D {...props} onUnavailable={onUnavailable} />}
    </Suspense>
  );
}
