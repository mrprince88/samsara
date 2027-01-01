import { useNavigation, usePreventRemove, type NavigationAction } from '@react-navigation/native';
import { useEffect, useRef, useState } from 'react';
import { create } from 'zustand';

const BACK = ['GO_BACK', 'POP'];

/**
 * For a page that has its own way of going. `go` is called when something is about to take it away, and calls `then`
 * once it's out of sight. `back`: it's closed, rather than left for another place.
 */
export function useLeaving(go: (then: () => void, back: boolean) => void) {
  const navigation = useNavigation();
  const [action, setAction] = useState<NavigationAction | null>(null);
  const going = useRef(false);
  usePreventRemove(action === null, ({ data }) => {
    // Another page takes its place, and there's nothing to see of that.
    if (data.action.type === 'REPLACE') return setAction(data.action);
    if (going.current) return;
    going.current = true;
    go(() => setAction(data.action), BACK.includes(data.action.type));
  });
  useEffect(() => {
    if (action) navigation.dispatch(action);
  }, [action, navigation]);
}

/** Which pages lie over the tabs and hide all of them. What can't be seen isn't drawn. */
const useCovers = create<{ over: readonly string[] }>(() => ({ over: [] }));
export const useIsCovered = () => useCovers(s => s.over.length > 0);

export const cover = (by: string) =>
  useCovers.setState(({ over }) => (over.includes(by) ? { over } : { over: [...over, by] }));
export const uncover = (by: string) => useCovers.setState(({ over }) => ({ over: over.filter(one => one !== by) }));
