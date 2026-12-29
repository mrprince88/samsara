import { useNavigation } from '@react-navigation/native';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Nav } from '../nav/types';
import { space } from '../theme';
import { IconButton, Txt } from './base';
import { Resting } from './Mark';

/** The top of either home. */
export function HomeTop() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.top, { paddingTop: insets.top + space.s }]}>
      <Resting />
      <Txt accessibilityRole="header" kind="title" maxFontSizeMultiplier={1.5} style={styles.name}>
        Samsara
      </Txt>
      <IconButton name="user" label="Profile" filled onPress={() => navigation.navigate('Profile')} testID="profile" />
    </View>
  );
}

const styles = StyleSheet.create({
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingLeft: 22,
    paddingRight: space.m,
    paddingBottom: space.s,
  },
  name: { flex: 1, fontSize: 22, fontWeight: '800', letterSpacing: -0.5 },
});
