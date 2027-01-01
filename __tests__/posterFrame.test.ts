import { placeWithin } from '../src/ui/posterFrame';

const none = { left: 0, top: 0, right: 0, bottom: 0, scene: 0 };

test('a poster without a frame is as large as its place, and a little more', () => {
  const place = placeWithin(400, 1.5, 480, none);
  expect(place.width).toBeCloseTo(424);
  expect(place.left).toBeCloseTo(-12);
  expect(place.top).toBeCloseTo(0);
});

test.each([
  { left: 0.02, top: 0.03, right: 0.02, bottom: 0.02 },
  { left: 0.1, top: 0, right: 0.02, bottom: 0.31 },
  { left: 0.01, top: 0.2, right: 0.01, bottom: 0.3 },
])('no frame is left to see', sides => {
  const frame = { ...sides, scene: 0 };
  const { width, height, left, top } = placeWithin(400, 1.5, 480, frame);
  expect(left + frame.left * width).toBeLessThanOrEqual(0);
  expect(left + (1 - frame.right) * width).toBeGreaterThanOrEqual(400);
  expect(top + frame.top * height).toBeCloseTo(0);
  expect(top + (1 - frame.bottom) * height).toBeGreaterThanOrEqual(480 - 0.01);
});

test('a poster that is empty at its top begins further down, as long as it still reaches the page', () => {
  const place = placeWithin(400, 1.5, 480, { ...none, scene: 0.1 }, 450);
  expect(place.top).toBeCloseTo(-0.1 * place.height);
  const lowest = placeWithin(400, 1.5, 480, { ...none, scene: 0.35 }, 450);
  expect(lowest.top + lowest.height).toBeCloseTo(450);
});
