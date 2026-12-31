/** Lets node import the app's own files that need nothing of the phone. */
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

const DATA = new URL('../../src/data/', import.meta.url);
const NATIVE = 'data:text/javascript,export const Device={},Player={},Downloads={}';

registerHooks({
  resolve(what, from, next) {
    if (what === 'react-native' || what.endsWith('/native')) {
      return { url: NATIVE, shortCircuit: true, format: 'module' };
    }
    if (what.startsWith('.') && from.parentURL) {
      const url = new URL(what, from.parentURL).href;
      const end = ['.ts', '.tsx', '/index.ts'].find(e => existsSync(fileURLToPath(url + e)));
      if (end) return { url: url + end, shortCircuit: true, format: 'module-typescript' };
    }
    return next(what, from);
  },
});
globalThis.require = path => JSON.parse(readFileSync(new URL(path, DATA)));

export const load = name => import(new URL(name, DATA).href);
