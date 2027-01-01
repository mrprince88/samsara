import { useEffect } from 'react';
import { AppState, Linking } from 'react-native';
import { create } from 'zustand';

/** Nuvio is another app, which plays films and shows. Whoever has it can go to one from here. */
const useStore = create<{ here: boolean }>(() => ({ here: false }));

const look = () =>
  Linking.canOpenURL('nuvio://meta')
    .then(here => useStore.setState({ here }))
    .catch(() => {});

export const useHasNuvio = () => useStore(s => s.here);

/** It can be installed while this app is open. */
export function useNuvioUpkeep() {
  useEffect(() => {
    look();
    const watch = AppState.addEventListener('change', state => {
      if (state === 'active') look();
    });
    return () => watch.remove();
  }, []);
}
