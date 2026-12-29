import { useEffect } from 'react';
import { AppState, Image } from 'react-native';
import { create } from 'zustand';
import { APP_VERSION_CODE } from '../config';
import { getValue, setValue, useLive } from '../data/db';
import { genreBooks } from '../data/chosen';
import { hindiBooks } from '../data/ours';
import { buildSections, itemIdsOf, makeShuffle } from '../data/homepage';
import { addBooks, fetchPopular, itemsById } from '../data/library';
import { POPULAR } from '../data/query';
import { shelvesOf } from '../data/shelves';
import type { SectionPlan, HomeList, HomeSection } from '../data/types';
import { isDrawn } from '../theme/jackets';
import { lookAt } from '../theme/looks';
import { refreshWeek, turnShelves } from './week';

const DAY = 24 * 60 * 60 * 1000;
/** Long enough for the first covers to have the connection to themselves. */
const SETTLED = 5000;

/** The books each home page shows before anyone scrolls, and a few more. */
const IN_SIGHT = 16;

/**
 * The lists the home pages draw on, the one that goes first at the front. The last is the app's own, so that there's
 * plenty to choose from before anything is fetched.
 */
function loadLists(): SectionPlan[][] {
  const kept = getValue<SectionPlan[][]>('homepage', []);
  if (getValue<number>('homepageFrom', 0) === APP_VERSION_CODE) return kept;
  // Not at the top of the file: it's long, and each version of the app only reads it once.
  const { sections, books } = require('../data/home.json') as HomeList;
  addBooks(books)
    .then(() => {
      setValue('homepage', [...getValue<SectionPlan[][]>('homepage', []).slice(0, -1), sections]);
      setValue('homepageFrom', APP_VERSION_CODE);
    })
    .catch(() => {});
  return [...kept.slice(0, -1), sections];
}

/** The same number always gives the same order. */
function orderOf(seed: number) {
  let state = seed;
  return makeShuffle(() => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  });
}

const anySeed = () => 1 + Math.floor(Math.random() * 2147483645);

const lists = loadLists();
const own = lists[lists.length - 1];
const seedNow = getValue('homepageOrder', 0) || anySeed();
const shuffle = orderOf(seedNow);

/** Only the first list for the first frame. The others join at the end of the page, where nothing moves for them. */
const useShown = create<{ shown: SectionPlan[][] }>(() => ({ shown: lists.slice(0, 1) }));

const sectionsIn = (list: SectionPlan[], order: ReturnType<typeof makeShuffle>) =>
  buildSections(list, itemsById(itemIdsOf(list)), order);

/** One group for each list. */
export function useHomeSections(): HomeSection[][] {
  const shown = useShown(s => s.shown);
  return useLive(['books'], () => shown.map(each => sectionsIn(each, shuffle)), [shown]);
}

/**
 * Settles what the next start opens with, and fetches its covers and their colours now, so it's whole from its first frame.
 * Without a connection it stays with the books whose covers are already here.
 */
async function getNextReady(list: SectionPlan[]) {
  const seed = anySeed();
  let wanted = 0;
  let missed = 0;
  const next = [sectionsIn(list, orderOf(seed))];
  for (const side of ['read', 'listen'] as const) {
    const { front, picks } = shelvesOf(next, side);
    const covers = [...front, ...picks].slice(0, IN_SIGHT).map(item => item.coverArt);
    wanted += covers.length;
    const takeTurns = async () => {
      for (let cover = covers.shift(); cover; cover = covers.shift()) {
        if (isDrawn(cover)) continue;
        await Image.prefetch(cover).catch(() => missed++);
        await lookAt(cover);
      }
    };
    await Promise.all([takeTurns(), takeTurns(), takeTurns()]);
  }
  // The odd cover is always missing.
  if (missed <= wanted / 4) setValue('homepageOrder', seed);
}

/** What people open most on archive.org this week, in its own order. */
async function fetchList(): Promise<SectionPlan[]> {
  const shelves = await Promise.all(
    Object.entries(POPULAR).map(
      async ([id, query]): Promise<SectionPlan> => ({
        id,
        type: 'books',
        label: 'Popular this week',
        ids: await fetchPopular(query),
        shuffle: false,
      }),
    ),
  );
  if (itemIdsOf(shelves).length === 0) throw new Error('The archive sent no books.');
  // The page starts with this list alone, and its row of subjects has to be whole by then.
  return [...shelves, ...own.filter(section => section.type === 'subjects')];
}

const isDue = (now: number) => Math.abs(now - getValue('homepageChecked', 0)) >= DAY;

/**
 * New books are asked for once a day, and join the page someone is looking at below everything that's there. From the next
 * start on they go first, with the app's own after them. If the connection fails, the next start tries again.
 */
export async function refreshLists(now = Date.now()) {
  const isTime = isDue(now);
  const fresh = isTime ? await fetchList().catch(() => null) : null;
  if (fresh) useShown.setState(({ shown }) => ({ shown: [...shown, fresh] }));
  const next = fresh ? [fresh, own] : getValue('homepage', lists);
  await getNextReady(next[0]);
  setValue('homepage', next);
  if (fresh) setValue('homepageChecked', now);
}

/** For the wheel to find them by length, and a book's page to find them by author. Once for each version of the app. */
async function keepGenres() {
  if (getValue<number>('genresKept', 0) === APP_VERSION_CODE) return;
  await addBooks([...genreBooks(), ...hindiBooks()]);
  setValue('genresKept', APP_VERSION_CODE);
}

/** A phone can keep the app open for days, and then nothing starts. Coming back to it counts as well. */
function keepWatch() {
  AppState.addEventListener('change', state => {
    if (state === 'background') turnShelves();
    if (state !== 'active') return;
    if (isDue(Date.now())) refreshLists().catch(() => {});
    refreshWeek().catch(() => {});
  });
}

let asked = false;

/** What the home pages ask the internet for themselves. What's on screen comes first; this can wait for it. */
export function useHomeUpkeep() {
  useEffect(() => {
    if (asked) return;
    const handle = requestIdleCallback(
      () => {
        asked = true;
        // Until the next order is ready with its covers, a new start shows the ones that are here by now.
        setValue('homepageOrder', seedNow);
        useShown.setState({ shown: lists });
        // The first time, the rest of the library is what's missing most. Later on it can wait.
        const wait = getValue('homepageChecked', 0) === 0 ? 0 : SETTLED;
        setTimeout(() => refreshLists().catch(() => {}), wait);
        setTimeout(() => keepGenres().catch(() => {}), SETTLED);
        setTimeout(() => refreshWeek().catch(() => {}), SETTLED);
        keepWatch();
      },
      { timeout: 1500 },
    );
    return () => cancelIdleCallback(handle);
  }, []);
}
