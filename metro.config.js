const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');

/**
 * What a library asks for and nothing here ever calls. It's left out of the app, so whoever wants to use more of one of
 * these has to take its line away first: the tests don't notice, as only the app is built by this.
 */
const UNUSED = [
  // Turns a page back into HTML, and brings a second copy of the names of all letters.
  { by: /[\\/]domutils[\\/]/, asked: /^dom-serializer$/ },
  // Whole colour schemes. Only the arithmetic behind them is needed, in src/theme/colors.ts.
  {
    by: /[\\/]material-color-utilities[\\/]index\.js$/,
    asked: /^\.\/(?!hct\/hct\.js|score\/|utils\/string_utils\.js)/,
  },
];

const config = {
  resolver: {
    resolveRequest(context, name, platform) {
      const isUnused = UNUSED.some(({ by, asked }) => by.test(context.originModulePath) && asked.test(name));
      return isUnused ? { type: 'empty' } : context.resolveRequest(context, name, platform);
    },
  },
  transformer: {
    getTransformOptions: async () => ({
      // Modules load on first use, so a launch only pays for the home screen.
      transform: { experimentalImportSupport: false, inlineRequires: true },
    }),
  },
};

module.exports = mergeConfig(getDefaultConfig(__dirname), config);
