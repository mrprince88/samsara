import React, { useEffect, useRef, type ReactNode } from 'react';
import { Animated, StyleSheet, useWindowDimensions, View } from 'react-native';
import { setPrefs, usePrefs, type PaperName, type ReaderFont, type ReaderWay } from '../state/prefs';
import { radius, space, TEXT, useColors, useIsDark } from '../theme';
import { PAPERS } from '../theme/papers';
import { Segmented, Txt } from './base';
import { Press, springTo, Touch } from './motion';
import { Sheet, SheetTitle } from './overlay';
import { Slide } from './Slide';

/** Letters and the space between their lines, from small to large. */
const SIZES = [
  [14, 23],
  [16, 27],
  [18.5, 31],
  [21, 35],
  [25, 40],
] as const;
const SIZE_NAMES = ['Smallest', 'Small', 'Medium', 'Large', 'Largest'];

const FONTS: Record<ReaderFont, { name: string; family: string }> = {
  serif: { name: 'Serif', family: 'Literata' },
  sans: { name: 'Sans', family: TEXT },
  mono: { name: 'Mono', family: 'monospace' },
  cursive: { name: 'Script', family: 'cursive' },
};

/** The paper chosen to read on. Until one is, it goes with the app. */
export function usePaper() {
  const dark = useIsDark();
  return PAPERS[usePrefs(s => s.readerPaper) ?? (dark ? 'night' : 'white')];
}

/** What stands out from the text: the colour of the page, or on paper that it wasn't made for, the ink. */
export function useLight(): string {
  const { ink, dark } = usePaper();
  const colors = useColors();
  return colors.dark === dark ? colors.accent : ink;
}

/** The type chosen to read in. */
export function useReadingType() {
  const [fontSize, lineHeight] = SIZES[usePrefs(s => s.readerStep)] ?? SIZES[2];
  return { fontFamily: FONTS[usePrefs(s => s.readerFont)].family, fontSize, lineHeight };
}

export function TextSettingsButton({ onPress }: { onPress: () => void }) {
  return (
    <Touch
      accessibilityLabel="Text settings"
      accessibilityRole="button"
      onPress={onPress}
      style={styles.textButton}
      testID="epub_settings"
    >
      <Txt kind="title" allowFontScaling={false}>
        Aa
      </Txt>
    </Touch>
  );
}

const WAYS: { value: ReaderWay; title: string; testID: string }[] = [
  { value: 'vertical', title: 'Vertical', testID: 'reader_vertical' },
  { value: 'horizontal', title: 'Horizontal', testID: 'reader_horizontal' },
];

/** Size, typeface and paper, for e-books and for the text of scanned pages alike. `ways` adds which way pages go. */
export function TextOptions({ ways }: { ways?: boolean }) {
  const colors = useColors();
  const { readerStep, readerFont, readerWay } = usePrefs();
  const { fontScale } = useWindowDimensions();
  const paper = usePaper();
  return (
    <View style={styles.options}>
      <View style={styles.sizes}>
        <Txt allowFontScaling={false} importantForAccessibility="no" style={styles.small}>
          A
        </Txt>
        <Slide
          at={readerStep}
          count={SIZES.length}
          edge={KNOB / 2}
          label="Text size"
          onDone={step => setPrefs({ readerStep: step })}
          onMove={step => setPrefs({ readerStep: step })}
          style={styles.slide}
          testID="reader_size"
          words={SIZE_NAMES[readerStep]}
        >
          {step => <Sizes at={readerStep} step={step} />}
        </Slide>
        <Txt allowFontScaling={false} importantForAccessibility="no" style={styles.large}>
          A
        </Txt>
      </View>
      <View style={styles.faces}>
        {(Object.keys(FONTS) as ReaderFont[]).map(font => {
          const chosen = readerFont === font;
          return (
            <Press
              key={font}
              accessibilityLabel={`${FONTS[font].name} letters`}
              accessibilityRole="button"
              accessibilityState={{ selected: chosen }}
              onPress={() => setPrefs({ readerFont: font })}
              shrink={0.95}
              style={[
                styles.face,
                { backgroundColor: chosen ? colors.primarySoft : colors.raised },
                { borderColor: chosen ? colors.primary : colors.raised },
              ]}
              testID={`reader_font_${font}`}
            >
              <Txt
                allowFontScaling={false}
                style={[
                  styles.sample,
                  { fontFamily: FONTS[font].family, color: chosen ? colors.onPrimarySoft : colors.text },
                ]}
              >
                Aa
              </Txt>
              <Txt
                kind="small"
                maxFontSizeMultiplier={1.3}
                style={{ color: chosen ? colors.onPrimarySoft : colors.muted }}
              >
                {FONTS[font].name}
              </Txt>
            </Press>
          );
        })}
      </View>
      <View style={styles.papers}>
        {(Object.keys(PAPERS) as PaperName[]).map(name => {
          const one = PAPERS[name];
          const chosen = one === paper;
          return (
            <Press
              key={name}
              accessibilityLabel={`${one.name} paper`}
              accessibilityRole="button"
              accessibilityState={{ selected: chosen }}
              onPress={() => setPrefs({ readerPaper: name })}
              shrink={0.92}
              style={styles.paper}
              testID={`reader_paper_${name}`}
            >
              <View
                style={[
                  styles.disc,
                  { backgroundColor: one.color, borderColor: chosen ? colors.primary : colors.outline },
                  chosen && styles.chosen,
                ]}
              >
                <Txt allowFontScaling={false} style={[styles.letter, { color: one.ink }]}>
                  A
                </Txt>
              </View>
              <Txt kind="small" maxFontSizeMultiplier={1.3} tone={chosen ? 'text' : 'muted'}>
                {one.name}
              </Txt>
            </Press>
          );
        })}
      </View>
      {ways ? (
        <View style={[styles.way, fontScale > 1.3 && styles.stacked]}>
          <Txt kind="label" tone="muted">
            Scroll
          </Txt>
          <View style={styles.ways}>
            <Segmented
              onCard
              label="Scroll direction"
              options={WAYS}
              value={readerWay}
              onChange={way => setPrefs({ readerWay: way })}
            />
          </View>
        </View>
      ) : null}
    </View>
  );
}

const KNOB = 28;

function Sizes({ at, step }: { at: number; step: number }) {
  const colors = useColors();
  const x = useRef(new Animated.Value(at * step)).current;
  useEffect(() => springTo(x, at * step, 4, 18), [at, step, x]);
  const whole = step * (SIZES.length - 1);
  return (
    <>
      <View style={[styles.track, { width: whole, backgroundColor: colors.outline }]} />
      <Animated.View
        style={[
          styles.track,
          styles.done,
          { width: whole, backgroundColor: colors.accent, transform: [{ scaleX: Animated.divide(x, whole) }] },
        ]}
      />
      {SIZES.map((_, i) => (
        <View
          key={i}
          style={[
            styles.stop,
            { left: KNOB / 2 + i * step - 4, backgroundColor: i <= at ? colors.accent : colors.outline },
          ]}
        />
      ))}
      <Animated.View style={[styles.knob, { backgroundColor: colors.primary, transform: [{ translateX: x }] }]} />
    </>
  );
}

/** The same choices by themselves, for pages that have no panel of their own. */
export function TextSettings({
  visible,
  onClose,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  children?: ReactNode;
}) {
  return (
    <Sheet visible={visible} onClose={onClose}>
      <SheetTitle>Text</SheetTitle>
      {children}
      <TextOptions />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  textButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  options: { gap: 22, paddingTop: space.m },
  sizes: { flexDirection: 'row', alignItems: 'center', gap: space.gutter, maxWidth: 560 },
  small: { fontSize: 16, lineHeight: 22 },
  large: { fontSize: 28, lineHeight: 34 },
  slide: { flex: 1, height: 48, justifyContent: 'center' },
  track: { position: 'absolute', left: KNOB / 2, height: 3, borderRadius: 2 },
  done: { transformOrigin: 'left' },
  stop: { position: 'absolute', width: 8, height: 8, borderRadius: 4 },
  knob: { position: 'absolute', left: 0, width: KNOB, height: KNOB, borderRadius: KNOB / 2 },
  faces: { flexDirection: 'row', gap: space.s, maxWidth: 560 },
  face: {
    flex: 1,
    minHeight: 76,
    borderRadius: 18,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingVertical: space.s,
  },
  sample: { fontSize: 25, lineHeight: 32 },
  papers: { flexDirection: 'row', justifyContent: 'space-between', maxWidth: 560 },
  paper: { flex: 1, minWidth: 48, alignItems: 'center', gap: 6 },
  disc: {
    width: 48,
    height: 48,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chosen: { borderWidth: 3 },
  way: { flexDirection: 'row', alignItems: 'center', gap: space.gutter, maxWidth: 560 },
  stacked: { flexDirection: 'column', alignItems: 'stretch', gap: space.s },
  ways: { flexGrow: 1 },
  letter: { fontSize: 18, lineHeight: 24, fontWeight: '700' },
});
