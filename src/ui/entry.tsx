import React, { memo } from 'react';
import { Linking, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { entryLabel, KIND, lineFor, pictureFor, scoreOf } from '../data/entryLook';
import { setKept, type Entry, type ListSummary, type Placed } from '../data/lists';
import { openEntry, openList } from '../nav/actions';
import { arrived } from '../state/arrivals';
import { showMessage } from '../state/messages';
import { radius, space, useColors, useLayout } from '../theme';
import { inkOn } from '../theme/colors';
import { subjectFor } from '../theme/subjects';
import { Icon, IconButton, Txt } from './base';
import { cardHeight } from './book';
import { Cover } from './Cover';
import { Burst, Press, SwapIcon } from './motion';
import { SubjectThumb } from './SubjectArt';
import { say } from './voice';

/** What's shown of an entry of the curated lists wherever it stands. */

/** Bookmarks it, and takes that back the second time. */
export function keepEntry({ id, kept }: Pick<Placed, 'id' | 'kept'>) {
  setKept(id, !kept);
  say(kept ? 'Taken back' : 'Up next');
  if (!kept) arrived('today');
}

/** Opens a website, or the app that someone has for it, such as YouTube's. */
export const openLink = (url: string): void => {
  Linking.openURL(url).catch(() => showMessage('There’s no app to open it in'));
};

/** Its picture, or the cover that's drawn for it. An essay has a part of its subject's drawing. */
export function EntryCover({
  entry,
  width,
  height = Math.round(width * KIND[entry.kind].shape),
  round = radius.m,
  shadow,
}: {
  entry: Pick<Placed, 'id' | 'title' | 'creator' | 'cover' | 'kind' | 'section'>;
  width: number;
  height?: number;
  round?: number;
  shadow?: boolean;
}) {
  if (entry.kind === 'essay') {
    return <SubjectThumb id={entry.id} subject={subjectFor(entry.section)} size={width} round={round} />;
  }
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

/** One entry on a shelf. */
export const EntryCard = memo(function EntryCard({
  entry,
  width,
  plain,
}: {
  entry: Placed;
  width: number;
  plain?: boolean;
}) {
  return (
    <View style={{ width }}>
      <Card entry={entry} width={width} plain={plain} />
    </View>
  );
});

/** A large one, as the books of the Read page are. */
export const WallEntry = memo(function WallEntry({ entry, width }: { entry: Placed; width: number }) {
  return (
    <View style={[styles.onWall, { width }]}>
      <Card entry={entry} width={width} onWall />
    </View>
  );
});

/** Its picture and its name, with a sign if it's bookmarked. */
function Card({
  entry,
  width,
  onWall,
  plain,
}: {
  entry: Placed;
  width: number;
  onWall?: boolean;
  /** Without the sign, where all of them have a bookmark. */
  plain?: boolean;
}) {
  return (
    <>
      <Press
        accessibilityLabel={entryLabel(entry)}
        accessibilityRole="button"
        onPress={() => openEntry(entry)}
        testID="entry"
      >
        <EntryCover entry={entry} width={width} round={onWall ? radius.s : undefined} />
        {entry.free || entry.aloud ? <Free aloud={!entry.free} small={width < 100} /> : null}
        <Txt kind="item" numberOfLines={2} style={styles.title}>
          {entry.title}
        </Txt>
        <Txt kind="small" tone="muted" numberOfLines={1} style={styles.line}>
          {lineFor(entry)}
        </Txt>
      </Press>
      {entry.kept && !plain ? <Ribbon foot={Math.round(width * KIND[entry.kind].shape)} /> : null}
    </>
  );
}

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

/** The sign on one that's bookmarked, at the foot of its picture: a drawn one has its name at the top. */
function Ribbon({ foot }: { foot: number }) {
  const colors = useColors();
  return (
    <View pointerEvents="none" style={[styles.said, { top: foot - 35, backgroundColor: colors.primary }]}>
      <Icon name="bookmark_filled" size={16} color={colors.onPrimary} />
    </View>
  );
}

/** The bookmark that puts an entry up next, as articles have one. */
function Keep({ entry }: { entry: Placed }) {
  const colors = useColors();
  const { kept } = entry;
  return (
    <IconButton
      name={kept ? 'bookmark_filled' : 'bookmark'}
      label={`Up next: ${entry.title}`}
      color={kept ? colors.accent : colors.muted}
      onPress={() => keepEntry(entry)}
      selected={kept}
      testID="keep"
    >
      <Burst on={kept} colors={[colors.primary, colors.accent]} reach={26} />
    </IconButton>
  );
}

/** An entry in a list, with a bookmark, or else the sign of what it is. */
export const EntryRow = memo(function EntryRow({ entry, keeps }: { entry: Placed; keeps?: boolean }) {
  const colors = useColors();
  const { kind, title, creator, year, section } = entry;
  const { name, sign, shape } = KIND[kind];
  const isEssay = kind === 'essay';
  const line = [keeps && isEssay ? null : name, creator ?? (year ? String(year) : null), keeps ? null : section]
    .filter(Boolean)
    .join(' · ');
  const width = shape < 1 ? 92 : 60;
  return (
    <View style={styles.entryRow}>
      <Press
        accessibilityLabel={entryLabel(entry)}
        accessibilityRole="button"
        onPress={() => openEntry(entry)}
        shrink={0.98}
        style={styles.entryPress}
        testID="entry_row"
      >
        <EntryCover entry={entry} width={width} round={shape === 1 ? radius.m : radius.s} />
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
        {keeps ? null : (
          <View style={[styles.sign, { backgroundColor: colors.dark ? '#FFFFFF1A' : '#00000012' }]}>
            <Icon name={sign} size={20} color={colors.text} />
          </View>
        )}
      </Press>
      {keeps ? <Keep entry={entry} /> : null}
    </View>
  );
});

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
  plain,
  style,
  testID,
}: {
  name: string;
  count?: string;
  entries: readonly Placed[];
  onAll?: () => void;
  /** All of them are bookmarked, and needn't say so. */
  plain?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const { fontScale } = useLayout();
  if (entries.length === 0) return null;
  const shapeOf = (one: Placed) => KIND[one.kind].shape;
  const mixed = entries.some(one => shapeOf(one) !== shapeOf(entries[0]));
  const widthOf = (one: Placed) => (mixed ? Math.round(TOGETHER / shapeOf(one)) : shelfWidth(one));
  const tallest = Math.max(...entries.map(one => Math.round(widthOf(one) * shapeOf(one))));
  const height = cardHeight(fontScale, tallest);
  return (
    <View style={style}>
      <CountedName name={name} count={count} onAll={onAll} testID={testID && `all_${testID}`} />
      <FlashList
        contentContainerStyle={styles.shelf}
        data={entries}
        horizontal
        ItemSeparatorComponent={Gap}
        keyExtractor={entry => entry.id}
        renderItem={({ item }) => <EntryCard entry={item} width={widthOf(item)} plain={plain} />}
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
      {lists.map(({ name, count, front }) => (
        <Press
          key={name}
          accessibilityLabel={`${name}, ${count}`}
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
            {count}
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
  onWall: { marginBottom: 22 },
  title: { marginTop: 10 },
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
    right: 7,
    width: 28,
    height: 28,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  entryRow: { flexDirection: 'row', alignItems: 'center', paddingRight: 10 },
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
  sign: { width: 42, height: 42, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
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
  list: { width: 188, borderRadius: radius.l, overflow: 'hidden', padding: space.gutter },
  listName: { fontSize: 18, lineHeight: 22, marginBottom: 2 },
  tilted: { position: 'absolute' },
  onCard: { borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
});
