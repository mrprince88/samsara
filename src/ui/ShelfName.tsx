import React from 'react';
import { StyleSheet } from 'react-native';
import type { Pressed } from '../state/flight';
import { space, useColors } from '../theme';
import { Icon, Txt } from './base';
import type { IconName } from './icons';
import { Press } from './motion';
import { Opener } from './Opener';

/** The name over a shelf or a list. All that's in it opens out of that. */
export function ShelfName({
  name,
  count,
  icon,
  onAll,
  testID,
}: {
  name: string;
  /** How many there are, or that there are more. */
  count?: string;
  /** What's on it: something to read, or something to hear. */
  icon?: IconName;
  onAll?: (card: Pressed) => void;
  testID?: string;
}) {
  const colors = useColors();
  const words = (
    <>
      {icon ? <Icon name={icon} size={22} color={colors.text} /> : null}
      <Txt kind="title" numberOfLines={2} style={[styles.name, icon && styles.beside]}>
        {name}
      </Txt>
      {count ? (
        <Txt kind="label" tone="muted">
          {count}
        </Txt>
      ) : null}
      {onAll ? <Icon name="chevron_right" size={16} color={colors.muted} /> : null}
    </>
  );
  const label = count && count !== ALL ? `${name}, ${count}` : name;
  return onAll ? (
    <Opener
      accessibilityHint="Shows them all"
      accessibilityLabel={label}
      inside={styles.heading}
      onOpen={onAll}
      testID={testID}
    >
      {words}
    </Opener>
  ) : (
    <Press accessibilityLabel={label} accessibilityRole="header" disabled style={styles.heading} testID={testID}>
      {words}
    </Press>
  );
}

export const ALL = 'All';

const styles = StyleSheet.create({
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 48,
    paddingLeft: space.l,
    paddingRight: 20,
    paddingVertical: 7,
  },
  name: { flex: 1 },
  beside: { marginLeft: space.xs },
});
