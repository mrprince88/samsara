import { FlashList } from '@shopify/flash-list';
import React, { memo, useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Animated, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { dayOf, episodesOf, stretchesOf, type Episode } from '../data/episodes';
import type { Show } from '../data/ours';
import { formatLength, unbroken } from '../data/text';
import { Player } from '../native';
import { markOpened } from '../state/account';
import { nextEpisode, playEpisode, TO_THE_END, useCurrentTrack, useHeardIn, usePlayer } from '../state/player';
import { radius, space, useColors, useLayout } from '../theme';
import { Chip, Icon, Progress, Txt } from '../ui/base';
import { Bars } from '../ui/Bars';
import { useDockSpace } from '../ui/dock';
import { PAGE_BAR } from '../ui/flight';
import { Hero } from '../ui/Hero';
import { Appear, Press, SwapIcon } from '../ui/motion';
import { OwnShelf } from '../ui/OwnShelf';
import { PageActions } from '../ui/PageActions';

/** A list that can move other things as it scrolls. */
const MovingList = Animated.createAnimatedComponent(FlashList) as unknown as typeof FlashList;

/** One year's episodes mustn't push the page along when they make way for another's. */
const STAY_PUT = { disabled: true };

const MORE = { radio: 'More radio shows', hindi: 'More in Hindi' };

function factsOf({ parts, years, seconds, collection }: Show, wide: boolean): [value: string, name: string][] {
  if (collection === 'hindi')
    return [
      [String(parts), 'Recordings'],
      ['Hindi', 'Language'],
    ];
  const [first, last] = years ?? [];
  return [
    [parts.toLocaleString('en'), 'Episodes'],
    first === undefined
      ? [formatLength(seconds), 'In all']
      : [first === last ? String(first) : wide ? `${first}–${last! % 100}` : `${first} to ${last}`, 'On air'],
  ];
}

/** A radio show, or a Hindi writer's recordings: hundreds of short things, any of which can be heard by itself. */
export function ShowBody({
  show,
  scroll,
  onTitle,
}: {
  show: Show;
  scroll: Animated.Value;
  onTitle: (end: number) => void;
}) {
  const { wide } = useLayout();
  const bottom = useDockSpace();
  const { top } = useSafeAreaInsets();
  const follow = Animated.event([{ nativeEvent: { contentOffset: { y: scroll } } }], { useNativeDriver: true });
  const episodes = episodesOf(show);
  const stretches = useMemo(() => stretchesOf(episodes), [episodes]);
  // It opens at the year someone has got to.
  const [chosen, setChosen] = useState(() => {
    const next = stretches.length > 0 ? nextEpisode(show.id) : 0;
    return Math.max(
      0,
      stretches.findIndex(({ to }) => next < to),
    );
  });
  const { from, to } = stretches[chosen] ?? { from: 0, to: episodes.length };
  const shown = useMemo(() => episodes.slice(from, to), [episodes, from, to]);
  const heard = useHeardIn(show.id);
  const track = useCurrentTrack();
  const current = track?.itemId === show.id ? track.id : null;
  const playing = usePlayer(s => s.playing);
  const waiting = usePlayer(s => s.buffering);

  const play = useCallback(
    (index: number) => {
      const state = usePlayer.getState();
      if (state.queue.tracks[state.index]?.id === episodes[index].fileId)
        return state.playing ? Player.pause() : Player.play();
      playEpisode(episodes, index);
      markOpened(show.item);
    },
    [episodes, show],
  );

  const hero = (
    <Hero book={show.item} facts={factsOf(show, wide)} scroll={scroll} onTitle={onTitle}>
      <Txt kind="heading" tone="accent" style={styles.line} testID="show_line">
        {show.line}
      </Txt>
    </Hero>
  );
  const chips =
    stretches.length > 0 ? (
      <ScrollView
        accessibilityRole="tablist"
        // The year someone has got to may be the tenth.
        contentOffset={{ x: Math.max(0, chosen - 1) * 74, y: 0 }}
        contentContainerStyle={styles.chips}
        horizontal
        showsHorizontalScrollIndicator={false}
        testID="show_years"
      >
        {stretches.map(({ name }, i) => (
          <Chip key={name} title={name} selected={i === chosen} onPress={() => setChosen(i)} testID="year" />
        ))}
      </ScrollView>
    ) : (
      <View style={styles.noChips} />
    );
  const about = <About show={show} />;
  const more = <OwnShelf shelf={show.collection} name={MORE[show.collection]} except={show.id} style={styles.more} />;
  const list = {
    contentContainerStyle: { paddingBottom: bottom },
    data: shown,
    extraData: [heard, current, playing, waiting],
    keyExtractor: (episode: Episode) => episode.fileId,
    maintainVisibleContentPosition: STAY_PUT,
    renderItem: ({ item, index }: { item: Episode; index: number }) => (
      <EpisodeRow
        episode={item}
        index={from + index}
        heard={heard.get(item.fileId) ?? 0}
        current={item.fileId === current}
        playing={item.fileId === current && playing}
        waiting={item.fileId === current && waiting}
        onPlay={play}
      />
    ),
    testID: 'show_page',
  };

  if (wide) {
    return (
      <View style={styles.panes}>
        <Animated.ScrollView
          contentContainerStyle={{ paddingBottom: bottom }}
          onScroll={follow}
          scrollEventThrottle={16}
          style={styles.flex}
        >
          {hero}
          <PageActions item={show.item} style={styles.inPage} />
          {about}
        </Animated.ScrollView>
        <View style={[styles.flex, { paddingTop: top + PAGE_BAR }]}>
          <FlashList {...list} ListHeaderComponent={chips} ListFooterComponent={more} />
        </View>
      </View>
    );
  }
  return (
    <MovingList
      {...list}
      ListHeaderComponent={
        <>
          {hero}
          {chips}
        </>
      }
      ListFooterComponent={
        <>
          {about}
          {more}
        </>
      }
      onScroll={follow}
      scrollEventThrottle={16}
    />
  );
}

const minutes = (seconds: number) =>
  seconds < 3600 ? `${Math.max(1, Math.round(seconds / 60))} min` : formatLength(seconds);

const EpisodeRow = memo(function EpisodeRow({
  episode,
  index,
  heard,
  current,
  playing,
  waiting,
  onPlay,
}: {
  episode: Episode;
  /** Where it stands in the whole show. */
  index: number;
  /** Milliseconds, or `TO_THE_END`. */
  heard: number;
  current: boolean;
  playing: boolean;
  /** For the archive to send it. */
  waiting: boolean;
  onPlay: (index: number) => void;
}) {
  const colors = useColors();
  const { title, date, latin, seconds } = episode;
  const done = heard === TO_THE_END;
  const part = done ? 1 : seconds > 0 ? heard / 1000 / seconds : 0;
  const length = part > 0 && !done ? `${minutes(Math.max(60, seconds - heard / 1000))} left` : minutes(seconds);
  const line = [date ? dayOf(date) : latin, length].filter(Boolean);
  return (
    <Press
      accessibilityLabel={[
        `${current ? 'Now on, number' : 'Number'} ${index + 1}`,
        title,
        ...line,
        done && !current ? 'heard' : '',
      ]
        .filter(Boolean)
        .join(', ')}
      accessibilityHint={playing ? 'Pauses it' : 'Plays it'}
      accessibilityRole="button"
      accessibilityState={{ busy: waiting }}
      onPress={() => onPlay(index)}
      shrink={0.98}
      style={styles.row}
      testID="episode"
    >
      <View style={styles.number}>
        {current ? (
          <Bars color={colors.accent} />
        ) : done ? (
          <Icon name="check" size={18} color={colors.accent} />
        ) : (
          <Txt kind="label" maxFontSizeMultiplier={1.2} numberOfLines={1} tone="muted" style={styles.digits}>
            {index + 1}
          </Txt>
        )}
      </View>
      <View style={styles.words}>
        <Txt kind="heading" numberOfLines={2} tone={current ? 'accent' : 'text'}>
          {title}
        </Txt>
        <Txt kind="label" tone="muted" numberOfLines={2}>
          {line.map(unbroken).join(' · ')}
        </Txt>
        {part > 0 ? (
          <View style={styles.progress}>
            <Progress value={part} />
          </View>
        ) : null}
      </View>
      <View style={[styles.play, { backgroundColor: colors.raised }]}>
        {waiting ? (
          <ActivityIndicator color={colors.text} />
        ) : (
          <SwapIcon name={playing ? 'pause' : 'play'} size={20} color={colors.text} />
        )}
      </View>
    </Press>
  );
});

/** What it is, and who gave it away on what terms. */
function About({ show: { about, by, licence, collection } }: { show: Show }) {
  const thanks = [by && `Shared on archive.org by ${by}.`, licence && `Licence: ${licence}.`].filter(Boolean).join(' ');
  return (
    <Appear style={styles.about}>
      <Txt accessibilityRole="header" kind="title" style={styles.heading}>
        {collection === 'radio' ? 'About this show' : 'About these recordings'}
      </Txt>
      <Txt>{about}</Txt>
      {thanks ? (
        <Txt kind="small" tone="muted" style={styles.thanks}>
          {thanks}
        </Txt>
      ) : null}
    </Appear>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  panes: { flex: 1, flexDirection: 'row' },
  inPage: { paddingHorizontal: space.l, paddingTop: space.gutter, maxWidth: 460 },
  line: { marginTop: 2 },
  chips: { gap: space.s, paddingHorizontal: space.l, paddingTop: 20, paddingBottom: space.m },
  noChips: { height: space.gutter },
  row: {
    minHeight: 68,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    paddingLeft: space.l,
    paddingRight: space.gutter,
    paddingVertical: 9,
  },
  number: { width: 36, alignItems: 'flex-start' },
  digits: { fontVariant: ['tabular-nums'] },
  words: { flex: 1, gap: 3, paddingRight: space.xs },
  progress: { marginTop: 5 },
  play: { width: 44, height: 44, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  about: { marginTop: space.xl, paddingHorizontal: space.l, maxWidth: 640 },
  heading: { marginBottom: space.s },
  thanks: { marginTop: space.m },
  more: { marginTop: space.l },
});
