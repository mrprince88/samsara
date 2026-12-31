import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { formatClock } from '../data/text';
import { Device, Player } from '../native';
import { usePlayer, useVoiceMenu } from '../state/player';
import { radius, space, useColors } from '../theme';
import { Icon, Txt } from './base';
import { Choice } from './Choice';
import type { IconName } from './icons';
import { Press } from './motion';
import { Sheet, SheetTitle } from './overlay';
import { VoiceMenu } from './VoiceMenu';

const REPEAT = [
  { icon: 'repeat', label: 'Repeat is off', short: 'Repeat' },
  { icon: 'repeat', label: 'Repeating the book', short: 'All' },
  { icon: 'repeat_one', label: 'Repeating this track', short: 'Track' },
] as const;

const SPEEDS = [0.5, 0.8, 1, 1.1, 1.2, 1.3, 1.5, 1.8, 2];
/** In minutes. */
const TIMERS: [number, string][] = [
  [5, '5 min'],
  [15, '15 min'],
  [30, '30 min'],
  [60, '1 hour'],
  [90, '1½ hours'],
  [120, '2 hours'],
];

/** How it plays: over and over or in which voice, how fast, and for how long. */
export function PlaySettings() {
  const repeat = usePlayer(s => s.repeat);
  const speed = usePlayer(s => s.speed);
  const sleepAt = usePlayer(s => s.sleepAt);
  const [sheet, setSheet] = useState<'speed' | 'timer' | null>(null);
  const close = () => setSheet(null);
  const language = usePlayer(s => s.queue.aloud?.language);
  const choosing = useVoiceMenu(s => s.open);
  useEffect(() => () => useVoiceMenu.setState({ open: false }), []);
  return (
    <View style={styles.tiles}>
      {/* Nobody has a text read to them over and over, but its voice is a matter of taste. */}
      {language ? (
        <Tile
          icon="voice"
          text="Voice"
          label="Choose a voice"
          on={false}
          onPress={() => useVoiceMenu.setState({ open: true })}
          testID="player_voice"
        />
      ) : (
        <Tile
          icon={REPEAT[repeat].icon}
          text={REPEAT[repeat].short}
          label={REPEAT[repeat].label}
          on={repeat > 0}
          onPress={() => Player.setRepeat((repeat + 1) % 3)}
          testID="player_repeat"
        />
      )}
      <Tile
        value={`${speed}×`}
        text="Speed"
        label={speed === 1 ? 'Speed, normal' : `Speed, ${speed} times normal`}
        on={speed !== 1}
        onPress={() => setSheet('speed')}
        testID="player_speed"
      />
      <Tile
        icon="clock"
        text={sleepAt > 0 ? <MinutesLeft until={sleepAt} /> : 'Sleep timer'}
        label={sleepAt > 0 ? 'Sleep timer is running' : 'Sleep timer'}
        on={sleepAt > 0}
        onPress={() => setSheet('timer')}
        testID="player_timer"
      />

      {language ? (
        <VoiceMenu visible={choosing} language={language} onClose={() => useVoiceMenu.setState({ open: false })} />
      ) : null}
      <Sheet visible={sheet === 'speed'} onClose={close}>
        <SheetTitle style={styles.title}>Speed</SheetTitle>
        {/* One set in an earlier version of the app can be in between. */}
        {[...new Set([...SPEEDS, speed])]
          .sort((a, b) => a - b)
          .map(value => (
            <Choice
              key={value}
              title={`${value}×`}
              note={value === 1 ? 'Normal' : undefined}
              selected={value === speed}
              onPress={() => {
                Player.setSpeed(value);
                close();
              }}
              testID={`speed_${value}`}
            />
          ))}
      </Sheet>
      <Sheet visible={sheet === 'timer'} onClose={close}>
        <Timers sleepAt={sleepAt} onClose={close} />
      </Sheet>
    </View>
  );
}

function Timers({ sleepAt, onClose }: { sleepAt: number; onClose: () => void }) {
  const now = useNow(1000);
  const start = (minutes: number) => {
    Player.setSleepTimer(minutes);
    onClose();
  };
  return (
    <>
      <View style={styles.head}>
        <SheetTitle style={styles.title}>Sleep timer</SheetTitle>
        {sleepAt > 0 ? (
          <Txt kind="label" tone="muted" style={styles.clock} testID="timer_left">
            {formatClock(Math.max(0, sleepAt - now) / 1000)} left
          </Txt>
        ) : null}
      </View>
      <Choice title="Off" selected={sleepAt <= 0} onPress={() => start(0)} testID="timer_off" />
      {TIMERS.map(([minutes, title]) => (
        <Choice
          key={minutes}
          title={title}
          note={`Stops at ${Device.clockAt(now + minutes * 60_000)}`}
          onPress={() => start(minutes)}
          testID={`timer_${minutes}`}
        />
      ))}
    </>
  );
}

/** A setting with its name under it, tinted while it's doing something. */
function Tile({
  icon,
  value,
  text,
  label,
  on,
  onPress,
  testID,
}: {
  icon?: IconName;
  value?: string;
  text: React.ReactNode;
  label: string;
  on: boolean;
  onPress: () => void;
  testID: string;
}) {
  const colors = useColors();
  const color = on ? colors.onPrimarySoft : colors.text;
  return (
    <Press
      accessibilityLabel={label}
      accessibilityRole="button"
      onPress={onPress}
      style={[styles.tile, { backgroundColor: on ? colors.primarySoft : colors.surface }]}
      testID={testID}
    >
      {icon ? (
        <Icon name={icon} size={22} color={color} />
      ) : (
        <Txt kind="heading" maxFontSizeMultiplier={1.4} style={{ color }}>
          {value}
        </Txt>
      )}
      <Txt kind="small" maxFontSizeMultiplier={1.4} numberOfLines={1} style={{ color }}>
        {text}
      </Txt>
    </Press>
  );
}

function useNow(everyMs: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(timer);
  }, [everyMs]);
  return now;
}

/** Counts in minutes: enough to know, and nothing on screen has to keep moving. */
function MinutesLeft({ until }: { until: number }) {
  return `${Math.max(1, Math.ceil((until - useNow(15_000)) / 60_000))} min left`;
}

const styles = StyleSheet.create({
  tiles: { flexDirection: 'row', gap: space.s, paddingHorizontal: space.gutter },
  tile: {
    flex: 1,
    minHeight: 64,
    borderRadius: radius.l,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    padding: space.xs,
  },
  head: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  title: { marginBottom: space.s },
  clock: { fontVariant: ['tabular-nums'] },
});
