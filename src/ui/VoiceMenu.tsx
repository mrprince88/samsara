import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { accentsOf, type Voice } from '../data/voices';
import { Player } from '../native';
import SoundView from '../native/SoundNativeComponent';
import { showMessage } from '../state/messages';
import { radius, space, useColors } from '../theme';
import { voiceColors } from '../theme/voices';
import { Icon, Loading, TextButton, Txt } from './base';
import { usePane } from './dock';
import { Press } from './motion';
import { Sheet, SHEET_SIDE, SheetTitle } from './overlay';
import { VoiceDial, type Stop } from './VoiceDial';

/** How often to look whether a voice has come, and how long to wait for one. */
const LOOK_MS = 1500;
const LONGEST_MS = 4 * 60_000;
/** A voice that's only passed on the way to another doesn't begin to read. */
const REST_MS = 240;

interface Known {
  voices: Voice[];
  /** The one that was chosen. Empty for whichever the phone takes. */
  now: string;
}

/** The voices a language can be read in, on a dial. One that isn't on the phone yet can be fetched there. */
export function VoiceMenu({ visible, language, onClose }: { visible: boolean; language: string; onClose: () => void }) {
  const [known, setKnown] = useState<Known | null>(null);
  /** Accents stay where they are when more of their voices arrive. */
  const [order, setOrder] = useState<string[]>([]);
  /** Those that are on their way, and since when. */
  const [coming, setComing] = useState<Record<string, number>>({});
  const waiting = Object.keys(coming).length > 0;

  // It takes the phone a moment to say what it has, so it's asked before the menu opens.
  useEffect(() => {
    let current = true;
    const look = () =>
      Player.voices(language).then(json => {
        if (!current) return;
        const { voices, now = '' } = JSON.parse(json) as Known;
        const regions = accentsOf(voices, language).map(accent => accent.region);
        setKnown(old => ({ voices, now: old?.now ?? now }));
        setOrder(old => (old.length > 0 ? old : inTheMiddle(regions)));
        const done = Object.entries(coming).filter(
          ([name, since]) => voices.some(voice => voice.name === name && voice.here) || Date.now() - since > LONGEST_MS,
        );
        if (done.length === 0) return;
        const names = done.map(([name]) => name);
        setComing(old => Object.fromEntries(Object.entries(old).filter(([name]) => !names.includes(name))));
        if (names.some(name => !voices.some(voice => voice.name === name && voice.here)))
          showMessage("The voice didn't come. Check your connection and try again.");
      });
    look();
    const timer = waiting ? setInterval(look, LOOK_MS) : undefined;
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [coming, language, visible, waiting]);

  const choose = useCallback(
    (now: string) => {
      setKnown(old => old && { ...old, now });
      Player.setVoice(language, now);
      // Nothing says more about a voice than hearing it.
      Player.play();
    },
    [language],
  );
  const fetch = useCallback((name: string) => {
    Player.fetchVoice(name);
    setComing(old => ({ ...old, [name]: Date.now() }));
  }, []);

  const stops = useMemo(() => stopsOf(known?.voices ?? [], language, order), [known?.voices, language, order]);
  const { height } = useWindowDimensions();
  const short = height < 720;

  return (
    <Sheet visible={visible} onClose={onClose}>
      <SheetTitle>Voice</SheetTitle>
      <View style={{ height: short ? 400 : 500 }}>
        {!known ? <Loading /> : null}
        {known && stops.length === 0 ? <None /> : null}
        {known && stops.length > 0 ? (
          <Choice stops={stops} now={known.now} coming={coming} short={short} onChoose={choose} onFetch={fetch} />
        ) : null}
      </View>
    </Sheet>
  );
}

/** The first one in the middle, so that there are others on either side of it. */
const inTheMiddle = (regions: string[]) => [
  ...regions.filter((_, i) => i % 2 === 1).reverse(),
  ...regions.filter((_, i) => i % 2 === 0),
];

function stopsOf(voices: readonly Voice[], language: string, order: readonly string[]): Stop[] {
  const accents = accentsOf(voices, language);
  const usual: Stop = { key: '', title: 'Usual', accent: 'Your phone’s choice', color: null, away: false };
  const main = accents[0]?.region;
  return order
    .flatMap(region => accents.find(accent => accent.region === region) ?? [])
    .flatMap((accent): Stop[] => [
      ...(accent.region === main ? [usual] : []),
      ...accent.voices.map(({ name, title, here }, i) => ({
        key: name,
        title,
        accent: accent.title,
        color: i % voiceColors(true).length,
        away: !here,
      })),
    ]);
}

function None() {
  return (
    <View style={styles.nothing}>
      <Txt tone="muted">Your phone has no voices for this language. Its settings may have more to offer.</Txt>
      <TextButton title="Open settings" onPress={() => Player.openVoiceSettings()} testID="voice_settings" />
    </View>
  );
}

function Choice({
  stops,
  now,
  coming,
  short,
  onChoose,
  onFetch,
}: {
  stops: readonly Stop[];
  now: string;
  coming: Record<string, number>;
  short: boolean;
  onChoose: (name: string) => void;
  onFetch: (name: string) => void;
}) {
  const colors = useColors();
  const [start] = useState(() =>
    Math.max(
      0,
      stops.findIndex(stop => stop.key === now),
    ),
  );
  const [front, setFront] = useState(start);
  const stop = stops[front];
  const { key, away } = stop;

  useEffect(() => {
    if (away || key === now) return;
    const timer = setTimeout(() => onChoose(key), REST_MS);
    return () => clearTimeout(timer);
  }, [away, key, now, onChoose]);

  const below = useSafeAreaInsets().bottom + space.l;
  const own = stop.color === null ? colors.text : voiceColors(colors.dark)[stop.color].color;
  return (
    <>
      <View style={[styles.stage, { height: short ? 84 : 136 }]}>
        {away ? (
          <Download name={stop.title} coming={key in coming} onPress={() => onFetch(key)} />
        ) : (
          <SoundView style={short ? styles.lowSound : styles.sound} tint={own} />
        )}
      </View>
      <Txt
        accessibilityLiveRegion="polite"
        adjustsFontSizeToFit
        kind="display"
        maxFontSizeMultiplier={1.2}
        numberOfLines={1}
        style={[styles.name, away && { color: colors.muted }]}
      >
        {stop.title}
      </Txt>
      {/* From one edge of the sheet to the other, and down to the last of the screen. */}
      <View style={[styles.dial, { bottom: -below }]}>
        <VoiceDial
          stops={stops}
          start={start}
          front={front}
          onFront={setFront}
          height={(short ? 236 : 270) + below}
          width={usePane()}
        />
      </View>
    </>
  );
}

function Download({ name, coming, onPress }: { name: string; coming: boolean; onPress: () => void }) {
  const colors = useColors();
  return (
    <Press
      accessibilityLabel={coming ? `Downloading ${name}` : `Download ${name}`}
      accessibilityRole="button"
      accessibilityState={{ busy: coming }}
      disabled={coming}
      onPress={onPress}
      style={[styles.download, { backgroundColor: coming ? colors.raised : colors.primary }]}
      testID="voice_download"
    >
      {coming ? (
        <ActivityIndicator size={22} color={colors.text} />
      ) : (
        <Icon name="download" size={22} color={colors.onPrimary} />
      )}
      <Txt kind="heading" style={{ color: coming ? colors.text : colors.onPrimary }}>
        {coming ? 'Downloading' : 'Download'}
      </Txt>
    </Press>
  );
}

const styles = StyleSheet.create({
  nothing: { gap: space.m, alignItems: 'flex-start' },
  stage: { alignItems: 'center', justifyContent: 'center' },
  sound: { width: 300, height: 112 },
  lowSound: { width: 300, height: 72 },
  dial: { position: 'absolute', left: -SHEET_SIDE, right: -SHEET_SIDE },
  name: { fontSize: 44, lineHeight: 56, textAlign: 'center', marginBottom: space.l },
  download: {
    minHeight: 54,
    minWidth: 190,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.m,
    paddingHorizontal: space.l,
    borderRadius: radius.pill,
  },
});
