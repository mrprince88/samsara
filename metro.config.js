const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');

/** Modules load on first use, so a launch only pays for the home screen. */
const config = {
  transformer: {
    getTransformOptions: async () => ({
      transform: { experimentalImportSupport: false, inlineRequires: true },
    }),
  },
};

module.exports = mergeConfig(getDefaultConfig(__dirname), config);
