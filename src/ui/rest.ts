import { useNavigation } from '@react-navigation/native';
import { useEffect, useRef } from 'react';

const RESTS = 250;

/** For a page that's scrolled: `keep` is called once it has come to rest, or when it's left before that. */
export function useAtRest(keep: () => void) {
  const navigation = useNavigation();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latest = useRef(keep);
  useEffect(() => {
    latest.current = keep;
  });
  const now = useRef(() => {
    clearTimeout(timer.current);
    timer.current = undefined;
    latest.current();
  });
  useEffect(() => {
    const stop = navigation.addListener('beforeRemove', () => timer.current && now.current());
    return () => {
      stop();
      clearTimeout(timer.current);
    };
  }, [navigation]);
  /** To be called whenever it moves. */
  return () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(now.current, RESTS);
  };
}
