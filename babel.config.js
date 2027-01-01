module.exports = {
  presets: ['module:@react-native/babel-preset'],
  plugins: [
    'babel-plugin-react-compiler',
    // htmlparser2 is published with `export * as`, which the preset leaves alone.
    '@babel/plugin-transform-export-namespace-from',
    './scripts/patterns.js',
  ],
};
