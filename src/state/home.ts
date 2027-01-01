import { useEffect } from 'react';
import { AppState, Image } from 'react-native';
import { create } from 'zustand';
import { APP_VERSION_CODE } from '../config';
import { getValue, setValue, useLive } from '../data/db';
import { genreBooks } from '../data/chosen';
import { whatsDone } from '../data/completed';
import { comics, hindiBooks } from '../data/ours';
import { buildSections, itemIdsOf, makeShuffle } from '../data/homepage';
import { isForGrownUps } from '../data/mappers';
import { addBooks, fetchNewest, fetchPopular, itemsById } from '../data/library';
import { NEWEST, POPULAR } from '../data/query';
import { shelvesOf } from '../data/shelves';
import type { SectionPlan, HomeList, HomeSection } from '../data/types';
import { isDrawn } from '../theme/jackets';
import { lookAt } from '../theme/looks';
import { usePrefs } from './prefs';
import { anyPlace, isFirstVisit, isLate, isTime, setReady, turnPages, useTurn, whenNew } from './turn';
import { refreshWeek, turnShelves } from './week';

/** Long enough for the first covers to have the connection to themselves. */
const SETTLED = 5000;

/** Someone who has been away this long doesn't mind that the page is another one. */
const AWAY = 30 * 60 * 1000;

/** The books each home page shows before anyone scrolls, and a few more. */
const IN_SIGHT = 16;

/**
 * The lists the home pages draw on, the one that goes first at the front. The last is the app's own, so that there's
 * plenty to choose from before anything is fetched.
 */
function loadLists(): SectionPlan[][] {
  const kept = getValue<SectionPlan[][]>('homepage', []);
  if (kept.length === 0) setValue('homepageFirst', { at: Date.now(), seed: anySeed(), place: anyPlace() });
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

/** In the order they're shown. The app's own list, otherwise the last, goes first to begin with. */
export const inOrder = (every: SectionPlan[][], ownFirst: boolean): SectionPlan[][] =>
  ownFirst ? [...every.slice(-1), ...every.slice(0, -1)] : every;

const all = loadLists();
const own = all[all.length - 1];
let firstVisit = isFirstVisit(Date.now());
const lists = inOrder(all, firstVisit);
const seedNow = (firstVisit && whenNew().seed) || getValue('homepageOrder', 0) || anySeed();
const shuffle = orderOf(seedNow);

/** Only the first list for the first frame. The others join at the end of the page, where nothing moves for them. */
const useShown = create<{ shown: SectionPlan[][] }>(() => ({ shown: lists.slice(0, 1) }));

const { place } = whenNew();

/** Nothing explicit is ever among them. Safe mode leaves out what's for grown-ups as well. */
function sectionsIn(list: SectionPlan[], order: ReturnType<typeof makeShuffle>, turn: number, hideAdult: boolean) {
  const items = itemsById(itemIdsOf(list));
  if (hideAdult) for (const [id, { title }] of items) if (isForGrownUps(title)) items.delete(id);
  return buildSections(list, items, order, place + turn);
}

/** One group for each list. */
export function useHomeSections(): HomeSection[][] {
  const shown = useShown(s => s.shown);
  const turn = useTurn(s => s.turn);
  const hideAdult = usePrefs(s => s.hideAdult);
  return useLive(['books'], () => shown.map(each => sectionsIn(each, shuffle, turn, hideAdult)), [
    shown,
    turn,
    hideAdult,
  ]);
}

/** Nearly all covers. The odd one is always missing. */
const ENOUGH = 3 / 4;
/** On a bad connection that has to do, or the same books would stay for good. */
const AT_LEAST = 1 / 3;

/** Fetches the covers someone sees first, with their colours, and says how large a part of them came. */
async function fetchCovers(sections: HomeSection[]): Promise<number> {
  let wanted = 0;
  let missed = 0;
  const done = whatsDone();
  for (const side of ['read', 'listen'] as const) {
    const { front, picks } = shelvesOf([sections], side, done);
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
  return wanted > 0 ? 1 - missed / wanted : 1;
}

/**
 * Settles what the next start opens with, now and after the next turn, and fetches the covers now, so it's whole from its first
 * frame. Without a connection it stays with the books whose covers are already here.
 */
async function getNextReady(list: SectionPlan[], now: number) {
  const seed = anySeed();
  const { turn } = useTurn.getState();
  const { hideAdult } = usePrefs.getState();
  if ((await fetchCovers(sectionsIn(list, orderOf(seed), turn, hideAdult))) >= ENOUGH) setValue('homepageOrder', seed);
  const next = await fetchCovers(sectionsIn(list, orderOf(seed), turn + 1, hideAdult));
  if (next >= (isLate(now) ? AT_LEAST : ENOUGH)) setReady(turn + 1);
}

const ASK: { id: string; label: string; ask: () => Promise<string[]>; newest?: boolean }[] = [
  ...Object.entries(POPULAR).map(([id, query]) => ({ id, label: 'Popular', ask: () => fetchPopular(query) })),
  ...Object.entries(NEWEST).map(([id, query]) => ({ id, label: 'New', ask: () => fetchNewest(query), newest: true })),
];

/** What people open most on archive.org, in its own order, and what's new. A list that doesn't come stays as it was. */
async function fetchList(): Promise<{ list: SectionPlan[]; whole: boolean }> {
  const before = new Map(getValue<SectionPlan[][]>('homepage', [])[0]?.map(section => [section.id, section.ids]));
  let missing = 0;
  const shelves = await Promise.all(
    ASK.map(async ({ id, label, ask, newest }): Promise<SectionPlan> => {
      const ids = await ask().catch(() => []);
      if (ids.length === 0) missing++;
      return { id, type: 'books', label, ids: ids.length > 0 ? ids : before.get(id) ?? [], shuffle: false, newest };
    }),
  );
  if (missing === ASK.length) throw new Error('The archive sent no books.');
  // The page starts with this list alone, and its row of subjects has to be whole by then.
  return { list: [...shelves, ...own.filter(section => section.type === 'subjects')], whole: missing === 0 };
}

/** Below everything that's there, if there's anything new in it. */
function join(list: SectionPlan[]) {
  const { shown } = useShown.getState();
  const known = new Set(shown.flatMap(itemIdsOf));
  if (itemIdsOf(list).some(id => !known.has(id))) useShown.setState({ shown: [...shown, list] });
}

/** Another version of the app may ask for other books. */
const isDue = (now: number) =>
  isTime(getValue('homepageChecked', 0), now) || getValue<number>('homepageVersion', 0) !== APP_VERSION_CODE;

/**
 * New books are asked for every two days, and join the page someone is looking at below everything that's there. From the next
 * start on they go first, with the app's own after them, or two hours after the app came to this phone. If the connection fails, the next start tries again.
 */
export async function refreshLists(now = Date.now()) {
  const fresh = isDue(now) ? await fetchList().catch(() => null) : null;
  if (fresh) join(fresh.list);
  const next = fresh ? [fresh.list, own] : getValue('homepage', all);
  await getNextReady(next[0], now);
  setValue('homepage', next);
  if (!fresh?.whole) return;
  setValue('homepageChecked', now);
  setValue('homepageVersion', APP_VERSION_CODE);
}

/** For the wheel to find them by length, and a book's page to find them by author. Once for each version of the app. */
async function keepGenres() {
  if (getValue<number>('genresKept', 0) === APP_VERSION_CODE) return;
  await addBooks([...genreBooks(), ...hindiBooks(), ...comics()]);
  setValue('genresKept', APP_VERSION_CODE);
}

/** A phone can keep the app open for days, and then nothing starts. Coming back to it counts as well. */
function keepWatch() {
  let left = Date.now();
  AppState.addEventListener('change', state => {
    if (state === 'background') {
      left = Date.now();
      turnShelves();
    }
    if (state !== 'active') return;
    // The covers that are here are those of the lists the next start would have had.
    if (Date.now() - left > AWAY) {
      const wasFirst = firstVisit;
      firstVisit = isFirstVisit(Date.now());
      if (turnPages() || wasFirst !== firstVisit) {
        useShown.setState({ shown: inOrder(getValue('homepage', all), firstVisit) });
      }
    }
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
        turnPages();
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
