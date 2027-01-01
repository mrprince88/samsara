import React, { memo, useCallback } from 'react';
import { Linking, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { entryLabel, KIND, lineFor, pictureFor, scoreOf } from '../data/entryLook';
import { setMark, type Entry, type ListSummary, type Mark, type Placed } from '../data/lists';
import { openEntry, openList } from '../nav/actions';
import { arrived } from '../state/arrivals';
import { showMessage } from '../state/messages';
import { radius, space, useColors, useLayout } from '../theme';
import { inkOn } from '../theme/colors';
import { subjectFor, subjectLook } from '../theme/subjects';
import { Icon, Txt } from './base';
import { Cover } from './Cover';
import { Burst, Press, SwapIcon } from './motion';
import { Sign } from './SubjectArt';
import { say } from './voice';

/** What's shown of an entry of the curated lists wherever it stands. */

/** Ticks it off, puts it up next or says no to it, and takes that back if it's said twice. */
export function markEntry(entry: Pick<Placed, 'id' | 'kind' | 'mark'>, mark: Mark) {
  const now = entry.mark === mark ? null : mark;
  setMark(entry.id, now);
  const words = { done: KIND[entry.kind].done, next: 'Up next', no: 'Not for you' };
  say(now ? words[now] : 'Taken back');
  if (now === 'next') arrived('today');
}

/** Opens a website, or the app that someone has for it, such as YouTube's. */
export const openLink = (url: string): void => {
  Linking.openURL(url).catch(() => showMessage('There’s no app to open it in'));
};

/** Its picture, or the cover that's drawn for it. */
export function EntryCover({
  entry,
  width,
  height = Math.round(width * KIND[entry.kind].shape),
  round = radius.m,
  shadow,
}: {
  entry: Pick<Entry, 'title' | 'creator' | 'cover' | 'kind'>;
  width: number;
  height?: number;
  round?: number;
  shadow?: boolean;
}) {
  return (
    <Cover
      plainToo
      uri={pictureFor(entry)}
      width={width}
      height={height}
      title={entry.title}
      creator={entry.creator}
      round={round}
      shadow={shadow}
    />
  );
}

/** Its score beside a star. */
export function Score({ entry, by, color }: { entry: Pick<Entry, 'score'>; by?: string | null; color?: string }) {
  const { dark, text } = useColors();
  const score = scoreOf(entry);
  if (!score) return null;
  return (
    <View accessible accessibilityLabel={`${score}${by ? ` on ${by}` : ' stars'}`} style={styles.score}>
      <Icon name="star" size={17} color={dark ? '#FFC44D' : '#B26A00'} />
      <Txt kind="label" style={[styles.strong, { color: color ?? text }]}>
        {by ? `${score} on ${by}` : score}
      </Txt>
    </View>
  );
}

/** One entry in a grid or on a shelf. */
export const EntryCard = memo(function EntryCard({
  entry,
  width,
  ticks,
}: {
  entry: Placed;
  width: number;
  /** There's a ring on each to tick it off with. Without it, only those that are ticked have a sign. */
  ticks?: boolean;
}) {
  const { title, mark } = entry;
  const off = mark === 'done' || mark === 'no';
  const open = useCallback(() => openEntry(entry), [entry]);
  return (
    <View style={{ width }}>
      <Press accessibilityLabel={entryLabel(entry)} accessibilityRole="button" onPress={open} testID="entry">
        <View style={off && styles.off}>
          <EntryCover entry={entry} width={width} />
        </View>
        {entry.free || entry.aloud ? <Free aloud={!entry.free} small={width < 100} /> : null}
        <Txt kind="item" numberOfLines={1} style={styles.title}>
          {title}
        </Txt>
        <Txt kind="small" tone="muted" numberOfLines={1} style={styles.line}>
          {lineFor(entry)}
        </Txt>
      </Press>
      {ticks ? <Tick entry={entry} /> : mark === 'done' || mark === 'next' ? <Said mark={mark} /> : null}
    </View>
  );
});

/** How much room a card takes under its picture, at the size someone has set their letters to. */
export const entryHeight = (width: number, shape: number, fontScale: number) =>
  Math.ceil(Math.round(width * shape) + 9 + 2 + (20 + 17) * fontScale + space.xs);

/** What can be opened right here. */
function Free({ aloud, small }: { aloud: boolean; small: boolean }) {
  const colors = useColors();
  return (
    <View pointerEvents="none" style={styles.freeRow}>
      <View style={[styles.free, { backgroundColor: colors.primary }]}>
        <Icon name={aloud ? 'audio' : 'book'} size={14} color={colors.onPrimary} />
        {small ? null : (
          <Txt kind="small" maxFontSizeMultiplier={1.1} style={[styles.strong, { color: colors.onPrimary }]}>
            Free
          </Txt>
        )}
      </View>
    </View>
  );
}

/** The sign on one that's finished, or wanted soon. */
function Said({ mark }: { mark: 'done' | 'next' }) {
  const colors = useColors();
  return (
    <View pointerEvents="none" style={[styles.said, { backgroundColor: colors.primary }]}>
      <Icon name={mark === 'done' ? 'check' : 'bookmark_filled'} size={16} color={colors.onPrimary} />
    </View>
  );
}

/** The ring that ticks an entry off. `plain` for one that isn't on a picture. */
function Tick({ entry, plain }: { entry: Placed; plain?: boolean }) {
  const colors = useColors();
  const done = entry.mark === 'done';
  const { done: word } = KIND[entry.kind];
  return (
    <Press
      accessibilityLabel={`${word}: ${entry.title}`}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: done }}
      onPress={() => markEntry(entry, 'done')}
      shrink={0.8}
      style={plain ? styles.plainTick : styles.tick}
      testID="tick"
    >
      <Burst on={done} colors={[colors.primary, colors.accent]} reach={24} />
      <View
        style={[
          styles.ring,
          done
            ? { backgroundColor: colors.primary, borderColor: colors.primary }
            : plain
            ? { borderColor: colors.outline }
            : styles.open,
        ]}
      >
        {done ? <SwapIcon name="check" size={17} color={colors.onPrimary} /> : null}
      </View>
    </Press>
  );
}

/** An entry in a list, with a ring to tick it off, or else the sign of what it is. */
export const EntryRow = memo(function EntryRow({ entry, ticks }: { entry: Placed; ticks?: boolean }) {
  const colors = useColors();
  const { kind, title, creator, year, section, mark } = entry;
  const { name, sign, shape } = KIND[kind];
  const isEssay = kind === 'essay';
  const line = [ticks && isEssay ? null : name, creator ?? (year ? String(year) : null), ticks ? null : section]
    .filter(Boolean)
    .join(' · ');
  const width = shape < 1 ? 92 : 60;
  const off = ticks && mark === 'done';
  return (
    <View style={styles.entryRow}>
      <Press
        accessibilityLabel={entryLabel(entry)}
        accessibilityRole="button"
        onPress={() => openEntry(entry)}
        shrink={0.98}
        style={[styles.entryPress, off && styles.rowOff]}
        testID="entry_row"
      >
        {isEssay ? (
          <EssaySign section={section} />
        ) : (
          <EntryCover entry={entry} width={width} round={shape === 1 ? radius.m : radius.s} />
        )}
        <View style={styles.entryWords}>
          <Txt kind="heading" numberOfLines={isEssay ? 3 : 2}>
            {title}
          </Txt>
          {line ? (
            <Txt kind="label" numberOfLines={1} tone="muted">
              {line}
            </Txt>
          ) : null}
        </View>
        {ticks ? null : (
          <View style={[styles.sign, { backgroundColor: colors.dark ? '#FFFFFF1A' : '#00000012' }]}>
            <Icon name={sign} size={20} color={colors.text} />
          </View>
        )}
      </Press>
      {ticks ? <Tick entry={entry} plain /> : null}
    </View>
  );
});

/** Essays have no pictures. The sign of their subject stands for them. */
export function EssaySign({ section, size = 60 }: { section: string; size?: number }) {
  const subject = subjectFor(section);
  const { ground, tint } = subjectLook(subject);
  return (
    <View style={[styles.essay, { width: size, height: size, backgroundColor: ground }]}>
      <Sign subject={subject} size={Math.round(size * 0.7)} color={tint} />
    </View>
  );
}

const Gap = () => <View style={styles.gap} />;

/** The name over a shelf with how many there are, which leads to all of them. */
export function CountedName({
  name,
  count,
  onAll,
  testID,
}: {
  name: string;
  count?: string;
  onAll?: () => void;
  testID?: string;
}) {
  const colors = useColors();
  return (
    <Press
      accessibilityHint={onAll ? 'Shows them all' : undefined}
      accessibilityLabel={count ? `${name}, ${count}` : name}
      accessibilityRole={onAll ? 'button' : 'header'}
      disabled={!onAll}
      onPress={onAll}
      shrink={0.98}
      style={styles.heading}
      testID={testID}
    >
      <Txt kind="title" numberOfLines={2} style={styles.flex}>
        {name}
      </Txt>
      {count ? (
        <Txt kind="label" tone="muted">
          {count}
        </Txt>
      ) : null}
      {onAll ? <Icon name="chevron_right" size={16} color={colors.muted} /> : null}
    </Press>
  );
}

/** How wide an entry is on a shelf. */
const shelfWidth = ({ kind }: Placed) => (kind === 'talk' ? 196 : kind === 'podcast' ? 142 : 112);
/** How high they all are where films stand beside talks. */
const TOGETHER = 148;

/** A row of entries under their name. */
export function EntryShelf({
  name,
  count,
  entries,
  onAll,
  style,
  testID,
}: {
  name: string;
  count?: string;
  entries: readonly Placed[];
  onAll?: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const { fontScale } = useLayout();
  if (entries.length === 0) return null;
  const shapeOf = (one: Placed) => KIND[one.kind].shape;
  const mixed = entries.some(one => shapeOf(one) !== shapeOf(entries[0]));
  const widthOf = (one: Placed) => (mixed ? Math.round(TOGETHER / shapeOf(one)) : shelfWidth(one));
  const height = Math.max(...entries.map(one => entryHeight(widthOf(one), shapeOf(one), fontScale)));
  return (
    <View style={style}>
      <CountedName name={name} count={count} onAll={onAll} testID={testID && `all_${testID}`} />
      <FlashList
        contentContainerStyle={styles.shelf}
        data={entries}
        horizontal
        ItemSeparatorComponent={Gap}
        keyExtractor={entry => entry.id}
        renderItem={({ item }) => (
          <View style={[styles.stand, { height }]}>
            <EntryCard entry={item} width={widthOf(item)} />
          </View>
        )}
        showsHorizontalScrollIndicator={false}
        style={{ height }}
        testID={testID}
      />
    </View>
  );
}

const TILTS = [
  { right: 58, turn: '-5deg', bottom: -22 },
  { right: 8, turn: '6deg', bottom: -16 },
] as const;

/** The curated lists of one kind, each a card with two of its covers. */
export function ListCards({ lists, style }: { lists: readonly ListSummary[]; style?: StyleProp<ViewStyle> }) {
  const colors = useColors();
  const { fontScale } = useLayout();
  const larger = Math.min(Math.max(1, fontScale), 1.3);
  if (lists.length === 0) return null;
  return (
    <ScrollView
      contentContainerStyle={styles.row}
      horizontal
      showsHorizontalScrollIndicator={false}
      style={style}
      testID="curated_lists"
    >
      {lists.map(({ name, count, done, front }) => (
        <Press
          key={name}
          accessibilityLabel={`${name}, ${done} of ${count} finished`}
          accessibilityRole="button"
          onPress={() => openList(name)}
          renderToHardwareTextureAndroid
          shrink={0.97}
          style={[styles.list, { height: Math.round(188 * larger), backgroundColor: colors.surface }]}
          testID="curated_list"
        >
          {front.map((entry, i) => (
            <View key={entry.id} style={[styles.tilted, { ...TILTS[i], transform: [{ rotate: TILTS[i].turn }] }]}>
              <EntryCover entry={entry} width={64} round={radius.s} />
            </View>
          ))}
          <Txt kind="title" maxFontSizeMultiplier={1.3} numberOfLines={2} style={styles.listName}>
            {name}
          </Txt>
          <Txt kind="label" maxFontSizeMultiplier={1.3} tone="muted">
            {done > 0 ? `${done} of ${count}` : count}
          </Txt>
        </Press>
      ))}
    </ScrollView>
  );
}

/** A round button on something that has a colour of its own. */
export function OnCard({
  icon,
  label,
  selected,
  filled,
  onPage,
  onPress,
  size = 48,
  testID,
  children,
}: {
  icon: React.ComponentProps<typeof Icon>['name'];
  label: string;
  selected?: boolean;
  /** For the main thing to do. */
  filled?: boolean;
  /** It stands on the page itself, where a darker spot wouldn't show. */
  onPage?: boolean;
  onPress: () => void;
  size?: number;
  testID?: string;
  children?: React.ReactNode;
}) {
  const colors = useColors();
  const lit = filled || selected;
  const back = lit
    ? colors.primary
    : colors.dark
    ? onPage
      ? '#FFFFFF24'
      : '#00000052'
    : onPage
    ? colors.raised
    : '#FFFFFF8C';
  return (
    <Press
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      shrink={0.86}
      style={[styles.onCard, { width: size, height: size, backgroundColor: back }]}
      testID={testID}
    >
      {children}
      <SwapIcon name={icon} size={22} color={lit ? inkOn(back) : colors.text} />
    </Press>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  strong: { fontWeight: '600' },
  score: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  off: { opacity: 0.38 },
  title: { marginTop: 9 },
  line: { marginTop: 2 },
  // The sign stands at the foot of the picture, whatever shape that is.
  freeRow: { height: 0, justifyContent: 'flex-end', paddingLeft: 7 },
  free: {
    position: 'absolute',
    left: 7,
    bottom: 7,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 26,
    paddingHorizontal: 9,
    borderRadius: radius.pill,
  },
  said: {
    position: 'absolute',
    top: 7,
    right: 7,
    width: 28,
    height: 28,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tick: {
    position: 'absolute',
    top: -3,
    right: -3,
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: {
    width: 29,
    height: 29,
    borderRadius: radius.pill,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  open: { borderColor: '#FFFFFF', backgroundColor: '#00000066' },
  plainTick: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  entryRow: { flexDirection: 'row', alignItems: 'center', paddingRight: 14 },
  entryPress: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingVertical: 9,
    paddingLeft: space.l,
    paddingRight: 6,
  },
  entryWords: { flex: 1, gap: 3 },
  rowOff: { opacity: 0.5 },
  sign: { width: 42, height: 42, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  essay: { borderRadius: radius.m, alignItems: 'center', justifyContent: 'center' },
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 48,
    paddingLeft: space.l,
    paddingRight: 20,
    paddingVertical: 7,
  },
  row: { paddingHorizontal: space.l, gap: space.m },
  shelf: { paddingHorizontal: space.l },
  gap: { width: space.m },
  stand: { justifyContent: 'flex-end' },
  list: { width: 188, borderRadius: radius.l, overflow: 'hidden', padding: space.gutter },
  listName: { fontSize: 18, lineHeight: 22, marginBottom: 2 },
  tilted: { position: 'absolute' },
  onCard: { borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
});
