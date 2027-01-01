import React from 'react';
import { StyleSheet, Text } from 'react-native';
import type { Link } from '../data/epub';
import { useLight } from './reading';

/** The words of a paragraph, to put in a text. Those that lead somewhere can be pressed. */
export function Linked({
  text,
  links,
  onFollow,
}: {
  text: string;
  links: readonly Link[];
  onFollow: (href: string) => void;
}) {
  const light = useLight();
  return (
    <>
      {links.map(({ from, to, href }, i) => (
        <React.Fragment key={from}>
          {text.slice(links[i - 1]?.to ?? 0, from)}
          <Text accessibilityRole="link" onPress={() => onFollow(href)} style={[styles.link, { color: light }]}>
            {text.slice(from, to)}
          </Text>
        </React.Fragment>
      ))}
      {text.slice(links[links.length - 1]?.to ?? 0)}
    </>
  );
}

const styles = StyleSheet.create({
  link: { textDecorationLine: 'underline' },
});
