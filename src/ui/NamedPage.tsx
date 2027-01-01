import React, { useEffect, type ReactNode } from 'react';
import { pageIsThere, type GrownPage, type Pressed } from '../state/flight';
import type { CoverSource } from '../theme';
import { Grown, growPage } from './flight';
import { Glow } from './Glow';
import { PageTop, Screen } from './screen';

const LIGHT = 420;

const pageOf = (title: string, light?: CoverSource): GrownPage => ({
  kind: 'page',
  light,
  head: (
    <>
      <Glow height={LIGHT} />
      <PageTop title={title} />
    </>
  ),
});

/** A page that begins with its name, and grows out of whatever opened it. */
export function NamedPage({
  id,
  title,
  light,
  glow,
  children,
}: {
  id: string;
  title: string;
  /** The cover that lights it, if it isn't the one that lights the app. */
  light?: CoverSource;
  /** Its light stands still while it's scrolled. */
  glow?: boolean;
  children: ReactNode;
}) {
  useEffect(() => {
    const frame = requestAnimationFrame(pageIsThere);
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <Grown id={id} page={pageOf(title, light)}>
      <Screen glow={glow ? LIGHT : undefined}>{children}</Screen>
    </Grown>
  );
}

/** Opens one. `id` and `title` are those it gives itself. */
export const growNamed = (id: string, title: string, card: Pressed, go: () => void, light?: CoverSource) =>
  growPage(id, card, pageOf(title, light), go);
