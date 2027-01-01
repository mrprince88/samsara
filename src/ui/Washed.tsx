import React from 'react';
import { NativeComponentRegistry, Text } from 'react-native';

/** Colour behind some of the letters of a paragraph, as #aarrggbb. */
export interface Wash {
  from: number;
  to: number;
  color: string;
}

/** Drawn by `page/Washes.kt`, along with the letters, so a highlighted paragraph takes no more room than any other. */
const TextEffect = NativeComponentRegistry.get<{
  effectName: string;
  effectProps: Readonly<{ all: string }>;
  children: React.ReactNode;
}>('RCTTextEffect', () => ({
  uiViewClassName: 'RCTTextEffect',
  validAttributes: { effectName: true, effectProps: true },
}));

/** The words of a paragraph, to put in a text. */
export function Washed({ text, washes }: { text: string; washes?: readonly Wash[] }) {
  if (!washes?.length) return text;
  const all = washes.map(({ from, to, color }) => `${from} ${to} ${color}`).join('\n');
  return (
    <TextEffect effectName="SamsaraWashes" effectProps={{ all }}>
      <Text>{text}</Text>
    </TextEffect>
  );
}
