import { create } from 'zustand';
import type { Side } from '../data/types';

/** How often something new has been kept on each side since the app opened. Its button hops each time. */
export const useArrivals = create<Record<Side, number>>(() => ({ read: 0, listen: 0 }));
export const arrived = (side: Side) => useArrivals.setState(s => ({ [side]: s[side] + 1 }));
