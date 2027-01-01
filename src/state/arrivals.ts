import { create } from 'zustand';

/** The tabs that things are kept behind. */
type Place = 'today' | 'read' | 'listen' | 'watch';

/** How often something new has been kept behind each tab since the app opened. Its button hops each time. */
export const useArrivals = create<Record<Place, number>>(() => ({ today: 0, read: 0, listen: 0, watch: 0 }));
export const arrived = (place: Place) => useArrivals.setState(s => ({ [place]: s[place] + 1 }));
