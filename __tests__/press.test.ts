import { createElement } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { Touch } from '../src/ui/motion';

// Drawings, which only Android can read.
jest.mock('../src/ui/icons', () => ({ icons: {} }));

/** A button, and a finger to press it with. */
function button() {
  const heard: string[] = [];
  const hear = (what: string) => () => heard.push(what);
  let page: ReactTestRenderer;
  act(() => {
    page = create(createElement(Touch, { onPress: hear('press'), onPressIn: hear('in'), onPressOut: hear('out') }));
  });
  const { props } = page!.root.find(part => part.props.pressRetentionOffset !== undefined);
  const at = (pageX: number, pageY: number) => ({ nativeEvent: { pageX, pageY, touches: [] } });
  return {
    heard,
    props,
    down: () => props.onPressIn(at(300, 500)),
    move: (x: number, y: number) => props.onPressMove(at(300 + x, 500 + y)),
    // In this order, as Android has it.
    up: () => {
      props.onPressOut(at(0, 0));
      props.onPress(at(0, 0));
    },
  };
}

test('a finger that slides a little still presses', () => {
  const { heard, down, move, up } = button();
  down();
  move(4, 3);
  move(-20, 12);
  up();
  expect(heard).toEqual(['in', 'out', 'press']);
});

test('wherever the layout thinks the button is', () => {
  // The library cancels a press by where it measured the button. Nothing is ever this far from it.
  expect(button().props.pressRetentionOffset).toBeGreaterThan(10_000);
});

test('a finger that slides away has changed its mind, and may change it back', () => {
  const { heard, down, move, up } = button();
  down();
  move(0, 90);
  up();
  expect(heard).toEqual(['in', 'out', 'out']);
  heard.length = 0;
  down();
  move(0, 90);
  move(0, 5);
  up();
  expect(heard).toEqual(['in', 'out', 'in', 'out', 'press']);
});

test('a screen reader presses without a finger, whatever the last one did', () => {
  const { heard, props, down, move } = button();
  down();
  move(0, 90);
  props.onPressOut({ nativeEvent: {} });
  heard.length = 0;
  props.onPress({ nativeEvent: {} });
  expect(heard).toEqual(['press']);
});
