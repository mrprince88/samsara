import { APP_VERSION, APP_VERSION_CODE } from '../src/config';

const read = (file: string): string => jest.requireActual('fs').readFileSync(file, 'utf8');

test('the version is the same everywhere', () => {
  const gradle = read('android/app/build.gradle');
  expect(gradle).toContain(`versionName "${APP_VERSION}"`);
  expect(gradle).toMatch(new RegExp(`versionCode ${APP_VERSION_CODE}\\s`));
  expect(JSON.parse(read('package.json')).version).toBe(APP_VERSION);
});
