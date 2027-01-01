import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { isNoteMark, type Link } from '../data/epub';
import { useLight } from './reading';

/** On either side of a footnote's number, for a finger to find it. */
const ROOM = '\u2005';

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
      {links.map((link, i) => {
        const { from, to, href } = link;
        const words = text.slice(from, to);
        const mark = isNoteMark(words, link);
        return (
          <React.Fragment key={from}>
            {text.slice(links[i - 1]?.to ?? 0, from)}
            <Text
              accessibilityLabel={mark ? `Footnote ${words.replace(/[^\p{L}\p{N}]/gu, '')}` : undefined}
              accessibilityRole="link"
              onPress={() => onFollow(href)}
              style={[mark ? styles.mark : styles.link, { color: light }]}
            >
              {mark ? ROOM + words + ROOM : words}
            </Text>
          </React.Fragment>
        );
      })}
      {text.slice(links[links.length - 1]?.to ?? 0)}
    </>
  );
}

const styles = StyleSheet.create({
  link: { textDecorationLine: 'underline' },
  mark: { fontWeight: '700' },
});
