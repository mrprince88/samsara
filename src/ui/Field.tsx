import React, { type ReactNode } from 'react';
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { radius, space, type, useColors } from '../theme';
import { Txt } from './base';

export function Field({ label, right, style, ...input }: TextInputProps & { label: string; right?: ReactNode }) {
  const colors = useColors();
  return (
    <View style={styles.field}>
      <Txt kind="heading">{label}</Txt>
      <View style={[styles.box, { backgroundColor: colors.surface, borderColor: colors.outline }]}>
        <TextInput
          {...input}
          accessibilityLabel={label}
          cursorColor={colors.primary}
          placeholderTextColor={colors.muted}
          style={[type.body, styles.input, { color: colors.text }, style]}
        />
        {right}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: space.s },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.m,
    borderWidth: 1,
  },
  input: {
    flex: 1,
    minHeight: 54,
    paddingHorizontal: space.gutter,
    paddingVertical: space.m,
    lineHeight: undefined,
  },
});
