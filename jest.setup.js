jest.mock('./src/native', () => ({
  Device: { notificationsEnabled: () => true, coverColors: async () => '' },
  Downloads: { list: () => '[]', folderName: () => '', onChange: () => {}, enqueue: jest.fn() },
  Player: {
    savedQueue: () => '',
    snapshot: () => ({ index: -1, positionMs: 0, playing: false, speed: 1, at: 0, durationMs: 0 }),
    onSnapshot: () => {},
    progressOf: jest.fn(() => ''),
    setQueue: jest.fn(),
    play: jest.fn(),
  },
}));
