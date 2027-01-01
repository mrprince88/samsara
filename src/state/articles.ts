import { useEffect } from 'react';
import { AppState } from 'react-native';
import { create } from 'zustand';
import { allArticles, chooseToday, fetchArticles, saveArticle, type Article } from '../data/articles';
import { whatsDone } from '../data/completed';
import { getValue, setValue } from '../data/db';
import { arrived } from './arrivals';
import { dateOf } from './turn';

const HOUR = 60 * 60 * 1000;
/** A new day begins when nearly everyone is asleep. */
const MORNING = 4 * HOUR;
/** Someone who opens the page on a slow connection sees the newest the phone has after this long. */
const PATIENCE = 6000;
/** Long enough for the first covers to have the connection to themselves. */
const SETTLED = 4000;
/** How many of the articles shown before are remembered. The list has never been longer than this. */
const MOST_SHOWN = 1200;

interface Day {
  day: number;
  ids: string[];
}

const NEVER: Day = { day: -1, ids: [] };
const kept = () => getValue<Day>('articlesToday', NEVER);

/** The day it is, as a number that goes up by one at four in the morning. */
export const dayOf = (now: number) => dateOf(now - MORNING);

interface Today {
  ids: string[];
  /** 'failed' only if there's nothing to show: whoever has articles needn't know that new ones didn't come. */
  status: 'ready' | 'loading' | 'failed';
}

const start = kept();
export const useToday = create<Today>(() => ({
  ids: start.ids,
  status: start.day === dayOf(Date.now()) && start.ids.length > 0 ? 'ready' : 'loading',
}));

let asking: Promise<void> | null = null;

/** Gets the new list once a day. Without a connection it's tried again the next time someone opens the app. */
export function refreshArticles(now = Date.now()): Promise<void> {
  const day = dayOf(now);
  if (getValue('articlesListed', -1) === day) return Promise.resolve();
  asking ??= fetchArticles(useToday.getState().ids)
    .then(() => setValue('articlesListed', day))
    .finally(() => {
      asking = null;
    });
  return asking;
}

const wait = (time: number) => new Promise<void>(resolve => setTimeout(resolve, time));

/** Chooses the day's articles from what the phone has. They stay the same until the next morning. */
function choose(day: number) {
  const shown = getValue<string[]>('articlesShown', []);
  const { ids: done } = whatsDone();
  const left = allArticles().filter(({ id }) => !done.has(id));
  const ids = chooseToday(left, new Set(shown), day).map(({ id }) => id);
  if (ids.length === 0) return useToday.setState({ status: 'failed' });
  setValue('articlesToday', { day, ids });
  setValue('articlesShown', [...ids, ...shown.filter(id => !ids.includes(id))].slice(0, MOST_SHOWN));
  useToday.setState({ ids, status: 'ready' });
}

let opening: Promise<void> | null = null;

/** Puts out the articles of the day, if they aren't there yet. */
export function openDay(now = Date.now()): Promise<void> {
  const day = dayOf(now);
  if (kept().day === day) return refreshArticles(now).catch(() => {});
  opening ??= (async () => {
    useToday.setState({ status: 'loading' });
    const fresh = refreshArticles(now).catch(() => {});
    // Whoever has nothing yet has to wait for the list, however long it takes.
    await (allArticles().length > 0 ? Promise.race([fresh, wait(PATIENCE)]) : fresh);
    choose(day);
  })().finally(() => {
    opening = null;
  });
  return opening;
}

export function setSaved(article: Article, save: boolean) {
  saveArticle(article.id, save);
  if (save) arrived('read');
}

/** Has the day's articles ready before anyone turns to them, and again whenever the app comes back. */
export function useArticlesUpkeep() {
  useEffect(() => {
    const timer = setTimeout(openDay, SETTLED);
    const watch = AppState.addEventListener('change', state => {
      if (state === 'active') openDay();
    });
    return () => {
      clearTimeout(timer);
      watch.remove();
    };
  }, []);
}
