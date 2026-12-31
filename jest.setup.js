jest.mock('./src/native', () => ({
  Device: {
    notificationsEnabled: () => true,
    coverColors: async () => '',
    readAsset: path => jest.requireActual('fs').readFileSync(`android/app/src/main/assets/${path}`, 'utf8'),
  },
  Downloads: { list: () => '[]', folderName: () => '', onChange: () => {}, enqueue: jest.fn() },
  Player: {
    savedQueue: () => '',
    snapshot: () => ({ index: -1, positionMs: 0, playing: false, speed: 1, at: 0, durationMs: 0 }),
    onSnapshot: () => {},
    progressOf: jest.fn(() => ''),
    heardIn: jest.fn(() => ''),
    setQueue: jest.fn(),
    artOf: jest.fn(() => ''),
    setArt: jest.fn(),
    play: jest.fn(),
  },
}));
