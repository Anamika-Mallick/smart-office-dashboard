import { useEffect, useState } from 'react';
import { simulator } from './simulator';

// Subscribes a component to the live device snapshot. Because `simulator` is a
// singleton, every caller sees the exact same state — the "one source of truth".
export function useDevices() {
  const [snapshot, setSnapshot] = useState(() => simulator.snapshot());

  useEffect(() => {
    simulator.start();
    const unsubscribe = simulator.subscribe(setSnapshot);
    return unsubscribe;
  }, []);

  return snapshot;
}
