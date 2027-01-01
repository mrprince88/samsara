import { useNavigation, useRoute } from '@react-navigation/native';
import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDetail } from '../data/library';
import type { Nav, Route } from '../nav/types';
import { CoverTheme, space } from '../theme';
import { TextButton, Txt } from '../ui/base';
import { Details } from '../ui/Details';
import { Screen, PageTop } from '../ui/screen';
import { useReadFirst } from '../ui/voice';

export function DescriptionScreen() {
  const { itemId } = useRoute<Route<'Description'>>().params;
  const detail = useDetail(itemId);
  return (
    <CoverTheme itemId={itemId} cover={detail?.coverArt}>
      <Screen glow={420}>
        <PageTop close />
        {detail ? <Content detail={detail} /> : null}
      </Screen>
    </CoverTheme>
  );
}

function Content({ detail }: { detail: NonNullable<ReturnType<typeof useDetail>> }) {
  const insets = useSafeAreaInsets();
  const first = useReadFirst(detail.title);
  const navigation = useNavigation<Nav>();
  return (
    <ScrollView contentContainerStyle={[styles.page, { paddingBottom: insets.bottom + space.l }]}>
      <Txt ref={first} accessibilityRole="header" kind="display">
        {detail.title}
      </Txt>
      {detail.creator ? (
        <Txt tone="muted" style={styles.creator}>
          {detail.creator}
        </Txt>
      ) : null}
      {detail.description ? (
        <View style={styles.text}>
          {detail.description.split(/\n{2,}/).map((paragraph, i) => (
            <Txt key={i} selectable>
              {paragraph}
            </Txt>
          ))}
        </View>
      ) : null}
      <Txt accessibilityRole="header" kind="title" style={styles.details}>
        Details
      </Txt>
      <Details detail={detail} />
      <View style={styles.link}>
        <TextButton
          title="See it on archive.org"
          onPress={() =>
            navigation.navigate('Web', { url: `https://archive.org/details/${detail.itemId}`, title: detail.title })
          }
          testID="on_archive"
        />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: {
    paddingHorizontal: space.l,
    paddingTop: space.m,
    width: '100%',
    maxWidth: 680,
    alignSelf: 'center',
  },
  creator: { marginTop: space.xs },
  text: { marginTop: space.l, gap: space.m },
  // The words in a button begin a little way into it.
  link: { flexDirection: 'row', marginTop: space.s, marginLeft: -space.m },
  details: { marginTop: space.xl, marginBottom: space.m },
});
