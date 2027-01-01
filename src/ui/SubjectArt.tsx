import React, { useState, type Ref } from 'react';
import { Image, StyleSheet, View, type ViewInstance } from 'react-native';
import { pictureOf, type Article } from '../data/articles';
import { radius, useColors } from '../theme';
import { signColor, subjectLook, type Subject } from '../theme/subjects';
import { arts, signs } from './drawings';
import type { Place } from './place';

/** The shape that stands for a subject. Its name is always beside it. */
export function Sign({ subject, size, color }: { subject: Subject; size: number; color?: string }) {
  const { dark } = useColors();
  return (
    <Image
      fadeDuration={0}
      source={signs[subject]}
      style={{ width: size, height: size }}
      tintColor={color ?? signColor(subject, dark)}
    />
  );
}

/** How the drawings were made. */
const DRAWN = { width: 342, height: 260 };
/** How high a drawing is for its width. */
export const DRAWING = DRAWN.height / DRAWN.width;

/** The drawing of a subject, over the whole width of what it's on. */
const Art = ({ subject, width }: { subject: Subject; width: number }) => (
  <Image
    fadeDuration={0}
    source={arts[subject]}
    style={[styles.art, { width, height: (width * DRAWN.height) / DRAWN.width }]}
  />
);

/** Parts of a drawing that look well by themselves: where they start, and how much of it they are. */
const CROPS = [
  { x: 60, y: 20, side: 240 },
  { x: 0, y: 60, side: 200 },
  { x: 30, y: 90, side: 170 },
  { x: 20, y: 0, side: 260 },
  { x: 132, y: 0, side: 210 },
] as const;

/** Two articles on one subject rarely get the same part of its drawing, and an article always gets the same one. */
function cropOf(id: string) {
  let hash = 7;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  return CROPS[hash % CROPS.length];
}

/** Where the whole drawing would be, if `square` shows the part of it that this article gets. */
export function drawingBehind(id: string, square: Place): Place {
  const { x, y, side } = cropOf(id);
  const scale = square.width / side;
  return {
    x: square.x - x * scale,
    y: square.y - y * scale,
    width: DRAWN.width * scale,
    height: DRAWN.height * scale,
  };
}

/** Asked for like this, a website that has a lighter kind of the same picture sends that one. */
const LIGHTER = { Accept: 'image/webp,image/*' };

/** An article's picture, or null while it has none that can be shown. */
function usePicture(article: Article, size: 'large' | 'small') {
  const uri = pictureOf(article.picture, size);
  // Remembering which address failed, not just that one did, keeps recycled rows honest.
  const [failed, setFailed] = useState<string | null>(null);
  if (!uri || failed === uri) return null;
  return {
    accessibilityIgnoresInvertColors: true,
    fadeDuration: 200,
    onError: () => setFailed(uri),
    resizeMethod: 'resize',
    resizeMode: 'cover',
    source: { uri, headers: LIGHTER },
  } as const;
}

/** Fills the rest of a card with the article's picture, or with its subject's drawing if it hasn't one. */
export function ArticlePicture({
  article,
  width,
  height,
  box,
  size = 'large',
  instant,
  onReady,
}: {
  article: Article;
  width: number;
  height?: number;
  box?: Ref<ViewInstance>;
  /** The small one is made for lists. It looks blurred here, but the phone has it at once. */
  size?: 'large' | 'small';
  /** For a picture that's already on the screen somewhere else. */
  instant?: boolean;
  /** Called once there's a picture to see. */
  onReady?: () => void;
}) {
  const picture = usePicture(article, size);
  return (
    <View ref={box} collapsable={false} style={[styles.picture, height ? { height } : styles.rest]}>
      {picture ? (
        <Image {...picture} fadeDuration={instant ? 0 : 200} onLoad={onReady} style={StyleSheet.absoluteFill} />
      ) : (
        <>
          {/* It stands at the foot of the card, and goes on below it when the words need the room. */}
          <View style={styles.rest} />
          <Art subject={article.subject} width={width} />
        </>
      )}
    </View>
  );
}

/** A small square for something that has no picture: a part of its subject's drawing. */
export function SubjectThumb({
  id,
  subject,
  size,
  round = radius.m,
  box,
}: {
  /** Of what it stands for. */
  id: string;
  subject: Subject;
  size: number;
  round?: number;
  /** To find out where on the screen it is. */
  box?: Ref<ViewInstance>;
}) {
  const { x, y, side } = cropOf(id);
  const scale = size / side;
  return (
    <View
      ref={box}
      collapsable={false}
      style={[
        styles.thumb,
        { width: size, height: size, borderRadius: round, backgroundColor: subjectLook(subject).ground },
      ]}
    >
      <View style={{ marginLeft: -x * scale, marginTop: -y * scale }}>
        <Art subject={subject} width={DRAWN.width * scale} />
      </View>
    </View>
  );
}

/** The article's picture for a list, as a small square, or else a part of its subject's drawing. */
export function ArticleThumb({
  article,
  size,
  round = radius.m,
  box,
}: {
  article: Article;
  size: number;
  round?: number;
  box?: Ref<ViewInstance>;
}) {
  const { id, subject } = article;
  const picture = usePicture(article, 'small');
  if (!picture) return <SubjectThumb box={box} id={id} subject={subject} size={size} round={round} />;
  return (
    <View
      ref={box}
      collapsable={false}
      style={[
        styles.thumb,
        { width: size, height: size, borderRadius: round, backgroundColor: subjectLook(subject).ground },
      ]}
    >
      <Image {...picture} style={{ width: size, height: size }} />
    </View>
  );
}

const styles = StyleSheet.create({
  // Drawn larger than it's shown in places, and never squeezed to fit.
  art: { flexShrink: 0, maxWidth: undefined },
  thumb: { overflow: 'hidden' },
  picture: { overflow: 'hidden' },
  rest: { flex: 1 },
});
