import React from 'react';
import { setCompleted, useIsCompleted } from '../data/completed';
import type { Item } from '../data/types';
import { showMessage } from '../state/messages';
import { useColors } from '../theme';
import { IconButton } from './base';
import { Burst } from './motion';

/** `item` is what's known of it, if it's one of the archive's. */
export function complete(id: string, on: boolean, item?: Item) {
  setCompleted(id, on, item);
  showMessage(on ? 'Completed. It won’t be picked for you again.' : 'Not completed any more');
}

/** The same words wherever it can be pressed. Without a name, it's that of the page it's on. */
export const completedLabel = (on: boolean, name?: string) =>
  name ? (on ? `Completed: ${name}` : `Mark ${name} as completed`) : on ? 'Completed' : 'Mark as completed';

export const completedIcon = (on: boolean) => (on ? 'done_filled' : 'done');

/** At the end of a row, to take it back. */
export function CompletedTick({ id, name, item }: { id: string; name: string; item?: Item }) {
  const colors = useColors();
  const on = useIsCompleted(id);
  return (
    <IconButton
      name={completedIcon(on)}
      label={completedLabel(on, name)}
      color={on ? colors.accent : colors.muted}
      onPress={() => complete(id, !on, item)}
      selected={on}
      testID="completed_tick"
    >
      <Burst on={on} colors={[colors.primary, colors.accent]} reach={26} />
    </IconButton>
  );
}
