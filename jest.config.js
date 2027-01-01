module.exports = {
  preset: '@react-native/jest-preset',
  setupFiles: ['./jest.setup.js'],
  testPathIgnorePatterns: ['/node_modules/', '/android/', '/__tests__/emulator/'],
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@material|@react-native|@react-navigation|htmlparser2|dom(utils|handler|elementtype|-serializer)|entities)/?)',
  ],
};
