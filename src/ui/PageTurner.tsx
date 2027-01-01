import React, { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import { Animated, PanResponder, StyleSheet, View, type GestureResponderEvent } from 'react-native';
import type { Block, Book } from '../data/epub';
import { leafOf, leavesOf, stretchesOf, type Laid, type Leaf, type Stretch } from '../data/leaves';
import { Loading, Txt } from './base';
import { askSizes, BLANK, BlockView, Heard, type Seen } from './BookBlock';
import { glideTo, OPENS, settleTo, Touch } from './motion';
import { useReadingType } from './reading';
import type { Wash } from './Washed';

export interface Turner {
  /** Goes to the page a block begins on, or the one with the line that's so far into it, from 0 to 1. */
  show: (block: number, part?: number) => void;
  /**
   * Turns to the page with the line that's so far into a block, from 0 to 1, if it isn't open. True if it is, or will be.
   * Unless it's `led`, nothing turns.
   */
  follow: (block: number, part: number, led: boolean) => boolean;
  /** Turns to the next page, or to the one before. */
  turn: (step: 1 | -1) => void;
}

/** A stretch of the book once it's laid out and divided into pages. */
interface Divided extends Stretch {
  laid: Laid[];
  leaves: Leaf[];
}

/** One page: which stretch it's in, and which of its leaves it is. */
interface Spot {
  of: Divided;
  leaf: number;
}

const idOf = ({ from, to }: Stretch) => `${from}-${to}`;
const NOTHING: ReadonlyMap<string, Divided> = new Map();

/** This much of the page at either side turns it with a tap. */
const EDGE = 0.24;

/** A book as pages that turn sideways. Only the page in front and those on either side of it are drawn. */
export function PageTurner({
  ref,
  book,
  dir,
  whole,
  start,
  top,
  bottom,
  margin,
  resting,
  spoken = -1,
  seen,
  washes,
  onPlace,
  onPress,
  onTurn,
}: {
  ref?: Ref<Turner>;
  book: Book;
  dir: string;
  /** False while the rest is on its way. */
  whole: boolean;
  /** The block to open at. */
  start: number;
  /** Room left free around the words. */
  top: number;
  bottom: number;
  margin: number;
  /** Something lies over the page, and a tap anywhere puts it away. */
  resting: boolean;
  /** The block that's being read aloud, which stands out from the others, or -1. */
  spoken?: number;
  /** What's looked at meanwhile. */
  seen?: Seen;
  /** What's highlighted, or lit up, of each block. */
  washes?: ReadonlyMap<number, readonly Wash[]>;
  /** The first block of the page, and the last. */
  onPlace: (first: number, last: number) => void;
  onPress: (event: GestureResponderEvent) => void;
  onTurn: () => void;
}) {
  const [box, setBox] = useState({ width: 0, height: 0 });
  const across = box.width - margin * 2;
  const room = box.height - top - bottom;
  const { fontFamily, fontSize } = useReadingType();

  const stretches = useMemo(() => stretchesOf(book.blocks, book.contents), [book]);
  // Whatever changes where lines end makes everything laid out so far useless.
  const layout = [across, room, fontFamily, fontSize].join();
  const [done, setDone] = useState({ layout, divided: NOTHING });
  const divided = done.layout === layout ? done.divided : NOTHING;

  // `turned` counts the pages turned, forwards less backwards. A page keeps its place in that row as long as it's drawn.
  const [at, setAt] = useState({
    turned: 0,
    block: Math.max(0, start),
    part: 0,
    leaf: null as { id: string; index: number } | null,
  });
  const stretch = Math.max(
    0,
    stretches.findIndex(one => at.block < one.to),
  );
  const find = (index: number) => (stretches[index] ? divided.get(idOf(stretches[index])) : undefined);
  const now = find(stretch);
  const id = now ? `${layout}/${idOf(now)}` : '';
  const leaf = !now
    ? 0
    : at.leaf?.id === id
    ? at.leaf.index
    : leafOf(now.leaves, now.laid, at.block - now.from, at.part);

  const before = find(stretch - 1);
  const after = find(stretch + 1);
  let previous: Spot | null = null;
  let next: Spot | null = null;
  if (now) {
    if (leaf > 0) previous = { of: now, leaf: leaf - 1 };
    else if (before) previous = { of: before, leaf: before.leaves.length - 1 };
    if (leaf + 1 < now.leaves.length) next = { of: now, leaf: leaf + 1 };
    else if (after) next = { of: after, leaf: 0 };
  }

  // The stretch being read is divided first, and those on either side of it while its first page is read.
  const wanted =
    room <= 0 || across <= 0
      ? undefined
      : [stretch, stretch + 1, stretch - 1].map(i => stretches[i]).find(one => one && !divided.has(idOf(one)));

  const place = now ? now.from + now.leaves[leaf].place : -1;
  const last = now ? now.from + now.leaves[leaf].last : -1;
  const told = useRef({ first: -1, last: -1, onPlace });
  useEffect(() => {
    told.current.onPlace = onPlace;
  });
  useEffect(() => {
    const was = told.current;
    if (place < 0 || (was.first === place && was.last === last)) return;
    told.current = { ...was, first: place, last };
    was.onPlace(place, last);
  }, [place, last]);

  const row = useRef(new Animated.Value(0)).current;
  const turn = (step: 1 | -1, byHand = true) => {
    const to = step > 0 ? next : previous;
    if (!to) return settleTo(row, at.turned);
    const turned = at.turned + step;
    setAt({
      turned,
      block: to.of.from + to.of.leaves[to.leaf].place,
      part: 0,
      leaf: { id: `${layout}/${idOf(to.of)}`, index: to.leaf },
    });
    if (byHand) settleTo(row, turned);
    else glideTo(row, turned, OPENS);
    if (byHand) onTurn();
  };
  useImperativeHandle(ref, () => ({
    turn: step => turn(step, false),
    show: (block, part = 0) => setAt(old => ({ turned: old.turned, block, part, leaf: null })),
    follow: (block, part, led) => {
      if (!now) return at.block === block;
      const isOn = (spot: Spot | null) =>
        spot !== null &&
        block >= spot.of.from &&
        block < spot.of.to &&
        leafOf(spot.of.leaves, spot.of.laid, block - spot.of.from, part) === spot.leaf;
      if (isOn({ of: now, leaf })) return true;
      if (!led) return false;
      // The next page turns as it would by hand. Any other is simply there.
      if (isOn(next)) turn(1, false);
      else {
        const inside = block >= now.from && block < now.to;
        const index = inside ? leafOf(now.leaves, now.laid, block - now.from, part) : 0;
        setAt(old => ({ turned: old.turned, block, part, leaf: inside ? { id, index } : null }));
      }
      return true;
    },
  }));

  const latest = useRef({ turn, turned: at.turned, width: box.width, open: { next, previous } });
  useEffect(() => {
    latest.current = { turn, turned: at.turned, width: box.width, open: { next, previous } };
  });
  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 9 && Math.abs(g.dx) > Math.abs(g.dy) * 1.4,
      onPanResponderMove: (_, g) => {
        const { turned, width, open } = latest.current;
        const free = g.dx < 0 ? open.next : open.previous;
        // Past the last page, or the first, it gives a little and no more.
        row.setValue(turned - (g.dx / Math.max(1, width)) * (free ? 1 : 0.2));
      },
      onPanResponderRelease: (_, g) => {
        const { width, turned } = latest.current;
        const far = Math.abs(g.dx) > width * 0.3 || (Math.abs(g.vx) > 0.25 && g.vx * g.dx > 0);
        if (far) latest.current.turn(g.dx < 0 ? 1 : -1);
        else settleTo(row, turned);
      },
      onPanResponderTerminate: () => settleTo(row, latest.current.turned),
    }),
  ).current;

  const spots = [previous, now ? { of: now, leaf } : null, next];
  return (
    <View
      {...pan.panHandlers}
      onLayout={e => {
        const { width, height } = e.nativeEvent.layout;
        setBox({ width, height });
      }}
      style={styles.frame}
      testID="epub_pages"
    >
      <Touch
        accessible={false}
        onPress={e => {
          const x = e.nativeEvent.pageX / Math.max(1, box.width);
          if (resting || (x >= EDGE && x <= 1 - EDGE)) onPress(e);
          else turn(x < EDGE ? -1 : 1);
        }}
        style={styles.flex}
      >
        <Animated.View style={[styles.flex, { transform: [{ translateX: Animated.multiply(row, -box.width) }] }]}>
          {spots.map((spot, i) =>
            spot ? (
              <LeafView
                key={`${idOf(spot.of)}/${spot.leaf}`}
                blocks={book.blocks}
                dir={dir}
                left={(at.turned + i - 1) * box.width + margin}
                spoken={spoken}
                seen={seen}
                spot={spot}
                top={top}
                washes={washes}
                width={across}
              />
            ) : null,
          )}
        </Animated.View>
      </Touch>
      {now ? null : (
        <View pointerEvents="none" style={styles.over}>
          <Loading />
        </View>
      )}
      {wanted ? (
        <Layout
          key={`${layout}/${idOf(wanted)}`}
          blocks={book.blocks}
          dir={dir}
          onDone={laid => {
            const one: Divided = { ...wanted, laid, leaves: leavesOf(laid, room) };
            setDone(old => ({
              layout,
              divided: new Map(old.layout === layout ? old.divided : NOTHING).set(idOf(wanted), one),
            }));
          }}
          stretch={wanted}
          tallest={room}
          waits={now !== undefined}
          width={across}
        />
      ) : null}
      {whole || next || !now ? null : (
        <View pointerEvents="none" style={[styles.rest, { bottom }]}>
          <Loading />
        </View>
      )}
    </View>
  );
}

/** Room on either side of a page for what's highlighted, which reaches a little past the letters. */
const SIDE = 4;

/** One page, cut out of its stretch. */
function LeafView({
  spot,
  spoken,
  seen,
  blocks,
  dir,
  left,
  top,
  washes,
  width,
}: {
  spot: Spot;
  spoken: number;
  seen?: Seen;
  washes?: ReadonlyMap<number, readonly Wash[]>;
  blocks: readonly Block[];
  dir: string;
  left: number;
  top: number;
  width: number;
}) {
  const { laid, leaves, from } = spot.of;
  const leaf = leaves[spot.leaf];
  const shown = laid.slice(leaf.first, leaf.last + 1);
  return (
    <View style={[styles.leaf, { left: left - SIDE, top, width: width + SIDE * 2, height: leaf.to - leaf.from }]}>
      {shown.map((one, i) => (
        <View key={i} style={[styles.block, { top: one.top - leaf.from, height: one.height }]}>
          <Heard index={from + leaf.first + i} spoken={spoken} seen={seen}>
            <BlockView
              block={blocks[from + leaf.first + i]}
              dir={dir}
              // A picture whose size came too late to be counted fits into the room it was given.
              tallest={Math.max(1, one.height - one.before - one.after)}
              washes={washes?.get(from + leaf.first + i)}
              width={width}
            />
          </Heard>
        </View>
      ))}
    </View>
  );
}

/** Lays a stretch out where nobody sees it, to learn how high everything in it is. */
function Layout({
  stretch,
  blocks,
  dir,
  width,
  tallest,
  waits,
  onDone,
}: {
  stretch: Stretch;
  blocks: readonly Block[];
  dir: string;
  width: number;
  tallest: number;
  /** There's a page to read meanwhile, so it can wait until that one has settled. */
  waits: boolean;
  onDone: (laid: Laid[]) => void;
}) {
  const [ready, setReady] = useState(false);
  const mine = useMemo(() => blocks.slice(stretch.from, stretch.to), [blocks, stretch]);
  useEffect(() => {
    let current = true;
    const timer = setTimeout(() => askSizes(mine, dir).then(() => current && setReady(true)), waits ? 400 : 0);
    return () => {
      current = false;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const type = useReadingType();
  const heights = useRef<{ top: number; height: number }[]>([]);
  const line = useRef(0);
  const left = useRef(mine.length + 1);
  if (!ready) return null;
  const tick = () => {
    if (--left.current > 0) return;
    onDone(
      mine.map((block, i): Laid => {
        const { top, height } = heights.current[i];
        // A picture that can't be read takes no room at all.
        const [above, below] = height > 0 ? BLANK[block.type] : [0, 0];
        return {
          top,
          height,
          before: above,
          after: below,
          lines: block.type === 'text' ? Math.max(1, Math.round((height - above - below) / line.current)) : 1,
          heading: block.type === 'heading',
        };
      }),
    );
  };
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={[styles.unseen, { width }]}
    >
      {/* One line, to count the others by. */}
      <Txt
        onLayout={e => {
          if (line.current > 0) return;
          line.current = e.nativeEvent.layout.height;
          tick();
        }}
        style={[styles.probe, type]}
      >
        A
      </Txt>
      {mine.map((block, i) => (
        <View
          key={i}
          collapsable={false}
          onLayout={e => {
            if (heights.current[i]) return;
            const { y, height } = e.nativeEvent.layout;
            heights.current[i] = { top: y, height };
            tick();
          }}
        >
          <BlockView block={block} dir={dir} tallest={tallest} width={width} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  frame: { flex: 1, overflow: 'hidden' },
  leaf: { position: 'absolute', overflow: 'hidden' },
  block: { position: 'absolute', left: 0, right: 0, paddingHorizontal: SIDE, overflow: 'hidden' },
  over: { ...StyleSheet.absoluteFill, justifyContent: 'center' },
  rest: { position: 'absolute', left: 0, right: 0 },
  unseen: { position: 'absolute', left: 0, top: 0, opacity: 0 },
  probe: { position: 'absolute' },
});
