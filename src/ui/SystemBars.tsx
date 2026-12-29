import React from 'react';
import { StatusBar } from 'react-native';

/** Light icons on dark screens, dark on light ones. The last one mounted wins. */
export function SystemBars({ light }: { light: boolean }) {
  return <StatusBar barStyle={light ? 'light-content' : 'dark-content'} />;
}
