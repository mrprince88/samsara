import { create } from 'zustand';
import type { Side } from '../data/types';

/** The places things are kept in. */
type Place = Side | 'articles' | 'today';

/** How often something new has been kept in each place since the app opened. Its button hops each time. */
export const useArrivals = create<Record<Place, number>>(() => ({ read: 0, listen: 0, articles: 0, today: 0 }));
export const arrived = (place: Place) => useArrivals.setState(s => ({ [place]: s[place] + 1 }));
