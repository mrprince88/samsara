import React, { type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { radius, space, useColors } from '../theme';
import { Icon, Txt } from './base';
import { Press } from './motion';

/** One of the lines of a sheet to choose from. Its words line up with the sheet's title. */
export function Choice({
  title,
  note,
  mark,
  selected,
  quiet,
  label,
  onPress,
  testID,
}: {
  title: string;
  note?: string;
  /** In front of the title. */
  mark?: ReactNode;
  selected?: boolean;
  /** It's behind you, and there only to go back to. */
  quiet?: boolean;
  label?: string;
  onPress: () => void;
  testID?: string;
}) {
  const colors = useColors();
  const chosen = selected && { color: colors.onPrimarySoft };
  return (
    <Press
      accessibilityLabel={label ?? [title, note].filter(Boolean).join(', ')}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      shrink={0.98}
      style={[styles.row, selected && { backgroundColor: colors.primarySoft }]}
      testID={testID}
    >
      {mark ? <View style={styles.mark}>{mark}</View> : null}
      <Txt kind="item" numberOfLines={2} style={[styles.title, chosen]} tone={quiet ? 'muted' : 'text'}>
        {title}
      </Txt>
      {note ? (
        <Txt kind="small" style={chosen} tone="muted">
          {note}
        </Txt>
      ) : null}
      {selected && !mark ? <Icon name="check" size={20} color={colors.onPrimarySoft} /> : null}
    </Press>
  );
}

/** How much further out than its words a line reaches. */
const REACH = space.m;

const styles = StyleSheet.create({
  row: {
    minHeight: 52,
    marginHorizontal: -REACH,
    paddingHorizontal: REACH,
    paddingVertical: space.s,
    borderRadius: radius.m,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
  },
  mark: { width: 28, alignItems: 'center' },
  title: { flex: 1 },
});
