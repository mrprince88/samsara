import React from 'react';
import { useColors } from '../theme';
import { IconButton } from './base';
import { Burst } from './motion';

/** The same words for every bookmark. Without a name, it's that of the page it's on. */
export const bookmarkLabel = (on: boolean, name?: string) =>
  name ? (on ? `Bookmarked: ${name}` : `Bookmark ${name}`) : on ? 'Bookmarked' : 'Bookmark';

export const bookmarkIcon = (on: boolean) => (on ? 'bookmark_filled' : 'bookmark');

/** The bookmark at the end of a row. On a card it takes the card's ink. */
export function BookmarkButton({
  name,
  on,
  onPress,
  ink,
  testID,
}: {
  /** Of what it's put on. */
  name: string;
  on: boolean;
  onPress: () => void;
  ink?: string;
  testID: string;
}) {
  const colors = useColors();
  return (
    <IconButton
      name={bookmarkIcon(on)}
      label={bookmarkLabel(on, name)}
      color={ink ?? (on ? colors.accent : colors.muted)}
      onPress={onPress}
      selected={on}
      testID={testID}
    >
      <Burst on={on} colors={ink ? [ink] : [colors.primary, colors.accent]} reach={26} />
    </IconButton>
  );
}
