import { linking } from '../src/nav/linking';

type State = {
  routes: { name: string; params?: object; state?: State }[];
  index?: number;
};

/** The names and last params a link leads to. */
function follow(path: string) {
  let state = linking.getStateFromPath!(path, linking.config as never) as State | undefined;
  const names: string[] = [];
  let params: object | undefined;
  while (state) {
    const route = state.routes[state.index ?? state.routes.length - 1];
    names.push(route.name);
    params = route.params;
    state = route.state;
  }
  return { names, params };
}

test('book links open the book over the home tab', () => {
  const place = {
    names: ['Tabs', 'ReadTab', 'ItemDetail'],
    params: { itemId: 'art_of_war_librivox' },
  };
  expect(follow('item/art_of_war_librivox')).toMatchObject(place);
  expect(follow('details/art_of_war_librivox')).toMatchObject(place);
});

test('search links carry the words, where to look and a time to run at', () => {
  expect(follow('search?for=Ghalib&by=author')).toMatchObject({
    names: ['Tabs', 'SearchTab', 'Search'],
    params: { for: 'Ghalib', by: 'author', at: expect.any(Number) },
  });
});

test('the player sits over the tabs', () => {
  const state = linking.getStateFromPath!('player', linking.config as never) as State;
  expect(state.routes.map(r => r.name)).toEqual(['Tabs', 'Player']);
});
