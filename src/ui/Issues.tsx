import React, { memo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { coverOfIssue, partOf, titleOfIssue } from '../data/issues';
import type { Issue, ItemDetail } from '../data/types';
import { radius, space, useLayout } from '../theme';
import { Skeleton, Txt } from './base';
import { Cover } from './Cover';
import { Press } from './motion';

/** How many stand side by side. */
export const ACROSS = 3;
const GAP = 12;
const SHAPE = 1.42;

/** Wider than high: whoever scanned it put a banner of their own before the cover. */
const WIDE = 0.9;
/** The issues that have one. */
const bannered = new Set<string>();
/** Those whose cover one server wouldn't give. The other has it too. */
const elsewhere = new Set<string>();

/** Issues in rows, so that a page can have them in the same list as everything else. */
export const inRows = (issues: readonly Issue[]): Issue[][] =>
  Array.from({ length: Math.ceil(issues.length / ACROSS) }, (_, i) => issues.slice(i * ACROSS, (i + 1) * ACROSS));

const NAME = { issue: 'Issue', volume: 'Volume', chapter: 'Chapter' };

const roomFor = (width: number) => Math.floor((width - space.l * 2 - GAP * (ACROSS - 1)) / ACROSS);

/** Three issues of a comic beside each other, each with its own cover. */
export const IssueRow = memo(function IssueRow({
  detail,
  issues,
  first,
  width,
  read,
  current,
  onOpen,
}: {
  detail: ItemDetail;
  issues: readonly Issue[];
  /** Where the first of them comes in the series, counting from 0. */
  first: number;
  /** Of the whole row. */
  width: number;
  /** How much of each has been read. */
  read: Map<string, number>;
  /** The one that was opened last. */
  current: string | null;
  onOpen: (issue: Issue) => void;
}) {
  return (
    <View style={styles.row}>
      {issues.map((issue, i) => (
        <IssueCard
          // By its place in the row, so that a row that scrolls back in uses the views it has.
          key={i}
          detail={detail}
          issue={issue}
          place={first + i}
          width={roomFor(width)}
          part={read.get(issue.fileId) ?? 0}
          current={issue.fileId === current}
          onOpen={onOpen}
        />
      ))}
    </View>
  );
});

function IssueCard({
  detail,
  issue,
  place,
  width,
  part,
  current,
  onOpen,
}: {
  detail: ItemDetail;
  issue: Issue;
  place: number;
  width: number;
  part: number;
  current: boolean;
  onOpen: (issue: Issue) => void;
}) {
  'use no memo';
  // The compiler can't tell when `bannered` and `elsewhere` change.
  const [, lookAgain] = useState(0);
  const { fontScale } = useLayout();
  const { number, title, fileId } = issue;
  const height = Math.round(width * SHAPE);
  const page = bannered.has(fileId) ? 1 : 0;
  const name = number ? `${NAME[partOf(detail)]} ${number}` : '';
  const state = part === 1 ? 'read' : part > 0 ? `${Math.max(1, Math.round(part * 100))}% read` : '';
  return (
    <Press
      accessibilityLabel={[name || `${place + 1} of ${detail.issues}`, title, state].filter(Boolean).join(', ')}
      accessibilityRole="button"
      onPress={() => onOpen(issue)}
      style={{ width }}
      testID="issue"
    >
      <View>
        <Cover
          uri={coverOfIssue(detail, issue, page, (place % 2 === 1) !== elsewhere.has(fileId))}
          width={width}
          height={height}
          mediaType="texts"
          title={titleOfIssue(detail.title, issue)}
          round={radius.s}
          plainToo={detail.part !== undefined}
          onShape={ratio => {
            if (page > 0 || ratio > WIDE) return;
            bannered.add(fileId);
            lookAgain(n => n + 1);
          }}
          onFail={() => {
            if (!detail.home?.twin || elsewhere.has(fileId)) return false;
            elsewhere.add(fileId);
            lookAgain(n => n + 1);
            return true;
          }}
        />
        {part > 0 ? (
          <View style={styles.track}>
            <View style={[styles.done, { width: `${Math.max(4, part * 100)}%` }]} />
          </View>
        ) : null}
      </View>
      {/* Room for two lines under each, so the rows are all as high. */}
      <Txt
        kind="label"
        numberOfLines={2}
        tone={current ? 'accent' : 'text'}
        style={[styles.name, { height: Math.ceil(LINE * 2 * fontScale) }]}
      >
        {title && number ? (
          <Txt kind="label" tone={current ? 'accent' : 'muted'}>
            {`${number} `}
          </Txt>
        ) : null}
        {title || name}
      </Txt>
    </Press>
  );
}

/** The shape of the issues on their way. */
export function IssuesWaiting({ width }: { width: number }) {
  const across = roomFor(width);
  return (
    <View accessibilityLabel="Loading" accessible>
      {[0, 1].map(row => (
        <View key={row} style={styles.row}>
          {Array.from({ length: ACROSS }, (_, i) => (
            <View key={i} style={{ width: across }}>
              <Skeleton style={{ width: across, height: Math.round(across * SHAPE) }} />
              <Skeleton style={[styles.waitingName, { width: across * 0.7 }]} />
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

const LINE = 19;

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: GAP, paddingHorizontal: space.l, paddingBottom: space.m },
  name: { marginTop: 7, lineHeight: LINE },
  waitingName: { height: 12, borderRadius: 6, marginTop: 10, marginBottom: LINE },
  // On any cover, whatever its colours.
  track: {
    position: 'absolute',
    left: 6,
    right: 6,
    bottom: 6,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#000000A6',
    overflow: 'hidden',
  },
  done: { height: 4, borderRadius: 2, backgroundColor: '#FFFFFF' },
});
