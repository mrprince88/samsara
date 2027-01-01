import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { KIND, lightOf, manyOf } from '../data/entryLook';
import type { Placed, Section } from '../data/lists';
import { openList } from '../nav/actions';
import { CoverTheme, radius, space, useColors } from '../theme';
import { subjectFor } from '../theme/subjects';
import { Icon, Txt } from './base';
import { EntryCover } from './entry';
import { Press } from './motion';
import { SignTile, SignTiles } from './SignTile';

const EDGE = 20;
const BETWEEN = 8;
/** How much of its pictures shows. The tile's foot cuts them off. */
const SHOWN = 0.86;

/** A part of a curated list, in the colour of the first picture in it. */
export const PartTile = memo(function PartTile({
  name,
  entries,
  width,
  onOpen,
}: {
  name: string;
  entries: readonly Placed[];
  width: number;
  onOpen: (name: string) => void;
}) {
  const pictured = entries.filter(({ cover }) => cover);
  const some = pictured.length > 0 ? pictured : entries;
  const { key, picture } = lightOf(some[0]);
  return (
    <CoverTheme itemId={key} cover={picture}>
      <Painted name={name} count={manyOf(entries[0].kind, entries.length)} some={some} width={width} onOpen={onOpen} />
    </CoverTheme>
  );
});

function Painted({
  name,
  count,
  some,
  width,
  onOpen,
}: {
  name: string;
  count: string;
  some: readonly Placed[];
  width: number;
  onOpen: (name: string) => void;
}) {
  const { glow, text } = useColors();
  const { shape } = KIND[some[0].kind];
  const across = shape < 1 ? 152 : shape === 1 ? 96 : 76;
  const down = Math.round(across * shape);
  return (
    <Press
      accessibilityLabel={`${name}, ${count}`}
      accessibilityRole="button"
      onPress={() => onOpen(name)}
      shrink={0.98}
      style={[styles.tile, { width, backgroundColor: glow }]}
      testID="list_part"
    >
      <View style={styles.words}>
        <Txt kind="title" maxFontSizeMultiplier={1.5} numberOfLines={2} style={styles.flex}>
          {name}
        </Txt>
        <Icon name="chevron_right" size={18} color={text} />
      </View>
      <Txt kind="label" maxFontSizeMultiplier={1.5} style={styles.count}>
        {count}
      </Txt>
      <View style={[styles.covers, { height: Math.round(down * SHOWN) }]}>
        {some.slice(0, Math.ceil((width - EDGE) / (across + BETWEEN))).map(entry => (
          <EntryCover key={entry.id} entry={entry} width={across} height={down} round={radius.s} />
        ))}
      </View>
    </Press>
  );
}

/** The parts of the essays. They have no pictures, so each has the sign of its subject. */
export const EssayTiles = ({ sections }: { sections: readonly Section[] }) => (
  <SignTiles>
    {sections.map(({ name, entries }) => (
      <SignTile
        key={name}
        name={name}
        count={manyOf('essay', entries.length)}
        subject={subjectFor(name)}
        lines={3}
        onPress={() => openList(entries[0].list, name)}
        testID="essay_section"
      />
    ))}
  </SignTiles>
);

const styles = StyleSheet.create({
  flex: { flex: 1 },
  tile: { borderRadius: 26, overflow: 'hidden', paddingTop: 17 },
  words: { flexDirection: 'row', alignItems: 'center', gap: space.m, paddingHorizontal: EDGE },
  count: { marginTop: 3, paddingHorizontal: EDGE },
  covers: { flexDirection: 'row', gap: BETWEEN, marginTop: 15, paddingLeft: EDGE },
});
