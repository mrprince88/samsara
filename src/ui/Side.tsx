import { useNavigation } from '@react-navigation/native';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Nav } from '../nav/types';
import { useHasLists } from '../state/lists';
import { space } from '../theme';
import { IconButton, Txt } from './base';
import { Resting } from './Mark';

/** The top of every home. */
export function HomeTop() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const hasLists = useHasLists();
  return (
    <View style={[styles.top, { paddingTop: insets.top + space.s }]}>
      <Resting />
      <Txt accessibilityRole="header" kind="title" maxFontSizeMultiplier={1.5} style={styles.name}>
        Samsara
      </Txt>
      {/* There's little to say of someone without lists, so they go straight to what can be set. */}
      <IconButton
        name="user"
        label={hasLists ? 'Yours' : 'Settings'}
        filled
        onPress={() => navigation.navigate(hasLists ? 'Yours' : 'Profile')}
        testID="profile"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingLeft: space.l,
    paddingRight: space.m,
    paddingBottom: space.s,
  },
  name: { flex: 1, fontSize: 22, fontWeight: '800', letterSpacing: -0.5 },
});
