import { useNavigation, useRoute } from '@react-navigation/native';
import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useDetail } from '../data/library';
import type { Nav, Route } from '../nav/types';
import { useBookInView } from '../state/book';
import { CoverTheme, space } from '../theme';
import { TextButton, Txt } from '../ui/base';
import { aboutKey } from '../ui/bookPages';
import { Details } from '../ui/Details';
import { useDockSpace } from '../ui/dock';
import { Glow } from '../ui/Glow';
import { NamedPage } from '../ui/NamedPage';
import { PageTop, useClockShade } from '../ui/screen';

/** All that's known of a book. */
export function DescriptionScreen() {
  const { itemId, known } = useRoute<Route<'Description'>>().params;
  const navigation = useNavigation<Nav>();
  const detail = useDetail(itemId);
  const bottom = useDockSpace();
  const { shade, onScroll } = useClockShade();
  const title = detail?.title ?? known?.title ?? '';
  const cover = detail?.coverArt ?? known?.coverArt;
  useBookInView(itemId, cover);
  return (
    <CoverTheme itemId={itemId} cover={cover}>
      <NamedPage id={aboutKey(itemId)} title={title} light={{ key: itemId, picture: cover }}>
        <ScrollView
          contentContainerStyle={{ paddingBottom: bottom }}
          onScroll={onScroll}
          scrollEventThrottle={16}
          showsVerticalScrollIndicator={false}
          testID="about"
        >
          <Glow height={420} />
          <PageTop title={title} note={detail?.creator ?? undefined} />
          {detail ? (
            <View style={styles.page}>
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
                    navigation.navigate('Web', { url: `https://archive.org/details/${itemId}`, title: detail.title })
                  }
                  testID="on_archive"
                />
              </View>
            </View>
          ) : null}
        </ScrollView>
        {shade}
      </NamedPage>
    </CoverTheme>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: space.l, maxWidth: 680 },
  text: { gap: space.m },
  // The words in a button begin a little way into it.
  link: { flexDirection: 'row', marginTop: space.s, marginLeft: -space.m },
  details: { marginTop: space.xl, marginBottom: space.m },
});
