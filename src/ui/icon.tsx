import React, { memo } from 'react';
import { Image } from 'react-native';
import { useColors } from '../theme';
import { icons, type IconName } from './icons';

export const Icon = memo(function Icon({ name, size = 24, color }: { name: IconName; size?: number; color?: string }) {
  const colors = useColors();
  return (
    <Image
      source={icons[name]}
      tintColor={color ?? colors.text}
      fadeDuration={0}
      style={{ width: size, height: size }}
    />
  );
});
