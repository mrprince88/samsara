import type { Block } from '../src/data/epub';
import { leafOf, leavesOf, stretchesOf, type Laid } from '../src/data/leaves';

/** Lays blocks out one under the other: paragraphs of so many lines of 30, with 8 above and below. */
function lay(...parts: (number | 'heading' | { picture: number })[]): Laid[] {
  let top = 0;
  return parts.map(part => {
    const lines = typeof part === 'number' ? part : 1;
    const inner = typeof part === 'object' ? part.picture : part === 'heading' ? 40 : lines * 30;
    const laid = { top, height: inner + 16, before: 8, after: 8, lines, heading: part === 'heading' };
    top += laid.height;
    return laid;
  });
}

describe('dividing a book into pages', () => {
  test('nothing is lost or said twice, and no page is fuller than there’s room for', () => {
    const laid = lay('heading', 7, 1, 12, 'heading', 3, { picture: 200 }, 40, 2, 'heading', 5, 9, 1, 1, 6);
    const leaves = leavesOf(laid, 330);
    leaves.forEach((leaf, i) => {
      expect(leaf.to - leaf.from).toBeLessThanOrEqual(330.5);
      expect(leaf.to).toBeGreaterThan(leaf.from);
      // Only blank space is left out between one page and the next.
      const next = leaves[i + 1];
      if (next) {
        expect(next.from).toBeGreaterThanOrEqual(leaf.to);
        expect(next.from - leaf.to).toBeLessThanOrEqual(16.5);
      }
    });
    expect(leaves[0].from).toBe(8);
    expect(leaves.at(-1)!.to).toBe(laid.at(-1)!.top + laid.at(-1)!.height - 8);
  });
  test('a page ends between two lines', () => {
    const laid = lay(100);
    for (const { from, to } of leavesOf(laid, 400)) {
      expect((from - 8) % 30).toBeCloseTo(0);
      expect((to - 8) % 30).toBeCloseTo(0);
    }
  });
  test('a heading goes over with what it stands above, and a picture stays whole', () => {
    const heading = leavesOf(lay(8, 'heading', 6), 310);
    expect(heading.map(({ first, last }) => [first, last])).toEqual([
      [0, 0],
      [1, 2],
    ]);
    const picture = leavesOf(lay(5, { picture: 200 }, 3), 300);
    expect(picture[0].last).toBe(0);
    expect(picture[1].first).toBe(1);
  });
  test('no line is left alone at either edge', () => {
    // Eleven lines, with room for ten.
    expect(leavesOf(lay(11), 305)[0].to).toBe(8 + 9 * 30);
    // Room for one line of the second paragraph.
    expect(leavesOf(lay(8, 6), 300)[0].last).toBe(0);
  });
  test('what is higher than a page is still shown to its end', () => {
    const leaves = leavesOf(lay({ picture: 1000 }), 300);
    expect(leaves).toHaveLength(4);
    expect(leaves[3].to).toBe(1008);
  });
  test('a page is found again by the block that begins on it', () => {
    const laid = lay('heading', 7, 30, 12, 3, 1, 25, 4);
    const leaves = leavesOf(laid, 330);
    leaves.forEach((leaf, i) => {
      const begins = laid[leaf.place].top + 8 >= leaf.from - 0.5;
      if (begins) expect(leafOf(leaves, laid, leaf.place)).toBe(i);
      else expect(leafOf(leaves, laid, leaf.place)).toBeLessThan(i);
    });
  });
  test('an empty stretch is one empty page', () => {
    expect(leavesOf([], 300)).toHaveLength(1);
    expect(leavesOf([{ top: 0, height: 0, before: 0, after: 0, lines: 1, heading: false }], 300)).toHaveLength(1);
  });
});

describe('stretches', () => {
  const text = (length: number): Block => ({ type: 'text', text: 'a'.repeat(length) });
  test('a chapter begins a new one, unless what came before is only a line or two', () => {
    const blocks = [text(20), text(2000), text(900), text(30), text(2000)];
    const contents = [0, 1, 2, 3, 4].map(index => ({ title: `${index}`, index }));
    expect(stretchesOf(blocks, contents)).toEqual([
      { from: 0, to: 2 },
      { from: 2, to: 3 },
      { from: 3, to: 5 },
    ]);
  });
  test('a book without chapters is divided too', () => {
    const stretches = stretchesOf(
      Array.from({ length: 1000 }, () => text(100)),
      [],
    );
    expect(stretches.map(({ from, to }) => to - from)).toEqual([250, 250, 250, 250]);
    expect(
      stretchesOf(
        Array.from({ length: 100 }, () => text(2000)),
        [],
      ).length,
    ).toBeGreaterThan(2);
    expect(stretchesOf([], [])).toEqual([]);
  });
});
