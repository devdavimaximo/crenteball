import { useCallback, useEffect, useRef, useState } from 'react';

import { StadiumSound } from '@/render/stage/StadiumSound';

const KEY = 'crenteball.muted';

function readMuted(): boolean {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

/** Owns the match's sound: one audio context per match, and a remembered mute. */
export function useStadiumSound(rain: number) {
  const soundRef = useRef<StadiumSound | null>(null);
  const [muted, setMuted] = useState(readMuted);
  const mutedRef = useRef(muted);

  useEffect(() => {
    // A device with no audio output must still be able to play the match.
    try {
      soundRef.current = new StadiumSound(rain, mutedRef.current);
    } catch (error) {
      console.warn('No sound on this device', error);
    }
    return () => {
      soundRef.current?.dispose();
      soundRef.current = null;
    };
  }, [rain]);

  const toggleMuted = useCallback(() => {
    const next = !mutedRef.current;
    mutedRef.current = next;
    setMuted(next);
    soundRef.current?.setMuted(next);
    try {
      localStorage.setItem(KEY, next ? '1' : '0');
    } catch {
      // Private browsing: the choice just lasts for this match.
    }
  }, []);

  return { soundRef, muted, toggleMuted };
}
