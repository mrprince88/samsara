import React from 'react';
import { StyleSheet, View } from 'react-native';
import { isAudioType } from '../data/mappers';
import { partOf } from '../data/issues';
import { formatLength, languageName } from '../data/text';
import type { ItemDetail } from '../data/types';
import { radius, space, useColors } from '../theme';
import { Txt } from './base';

const many = (n: number, one: string, more: string) => `${n.toLocaleString('en')} ${n === 1 ? one : more}`;

/** What the parts of a series of comics are called. */
export const PARTS = { issue: 'Issues', volume: 'Volumes', chapter: 'Chapters' };

/** What stands beside the cover: a value and what it is. */
export function factsBeside(detail: ItemDetail): [value: string, name: string][] {
  const { mediaType, seconds = 0, parts = 0, pages = 0, year, language, issues } = detail;
  const facts = isAudioType(mediaType)
    ? [
        [seconds >= 60 && formatLength(seconds), 'Length'],
        [parts > 1 && String(parts), 'Parts'],
      ]
    : issues
    ? [[issues.toLocaleString('en'), PARTS[partOf(detail)]]]
    : [
        [year, 'This edition'],
        [pages > 0 && pages.toLocaleString('en'), pages === 1 ? 'Page' : 'Pages'],
      ];
  return [...facts, [languageName(language ?? ''), 'Language']].filter((fact): fact is [string, string] => !!fact[0]);
}

/** Everything the archive's catalogue knows about a book, laid out to be looked up. */
export function Details({ detail }: { detail: ItemDetail }) {
  const colors = useColors();
  const { mediaType, seconds = 0, parts = 0, pages = 0, publisher, year, rating, issues } = detail;
  const audio = isAudioType(mediaType);
  const rows = [
    [detail.creators.length > 1 ? 'Authors' : 'Author', detail.creators.join('\n')],
    ['Published', [publisher, year].filter(Boolean).join(', ')],
    ['Length', audio ? seconds >= 60 && formatLength(seconds) : pages > 0 && many(pages, 'page', 'pages')],
    ['Parts', audio && parts > 1 && String(parts)],
    [PARTS[partOf(detail)], !!issues && String(issues)],
    ['Language', languageName(detail.language ?? '')],
    ['Rating', !!rating && `${Math.round(rating)} out of 5`],
  ].filter((row): row is [string, string] => !!row[1]);
  if (rows.length === 0) return null;
  return (
    <View style={[styles.card, { backgroundColor: colors.surface }]} testID="details">
      {rows.map(([name, value], i) => (
        <View
          key={name}
          accessible
          style={[styles.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border }]}
        >
          <Txt kind="label" tone="muted" style={styles.name}>
            {name}
          </Txt>
          <Txt kind="label" style={styles.value}>
            {value}
          </Txt>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.l, paddingHorizontal: space.gutter },
  row: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.m, paddingVertical: space.m },
  name: { minWidth: 88 },
  value: { flex: 1, minWidth: 140 },
});
