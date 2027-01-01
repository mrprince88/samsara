import { DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import React, { useEffect } from 'react';
import { SafeAreaProvider, initialWindowMetrics, useSafeAreaInsets } from 'react-native-safe-area-context';
import { navigationRef } from './src/nav/actions';
import { linking } from './src/nav/linking';
import { TabsScreen } from './src/nav/Tabs';
import type { RootParams } from './src/nav/types';
import { sync } from './src/state/account';
import { useArticlesUpkeep } from './src/state/articles';
import { useAppBook } from './src/state/book';
import { watchPlayer } from './src/state/finished';
import { useListsUpkeep } from './src/state/lists';
import { useLowMessages } from './src/state/messages';
import { useNuvioUpkeep } from './src/state/nuvio';
import { checkNotices } from './src/state/notices';
import { ThemeProvider, useColors, useIsDark } from './src/theme';
import { CoverForSystem } from './src/ui/CoverForSystem';
import { useDockHeight } from './src/ui/dock';
import { useStill } from './src/ui/motion';
import { Notices } from './src/ui/Notices';
import { MessageHost } from './src/ui/overlay';
import { OpeningHost } from './src/ui/Pages';
import { SystemBars } from './src/ui/SystemBars';

const Stack = createNativeStackNavigator<RootParams>();

/** For pages that grow out of something on the page before, which has to be seen behind them for that. */
const MOVES_ITSELF = {
  presentation: 'transparentModal',
  animation: 'none',
  contentStyle: { backgroundColor: 'transparent' },
} as const;

export default function App() {
  const book = useAppBook();
  useArticlesUpkeep();
  useListsUpkeep();
  useNuvioUpkeep();
  useEffect(() => {
    const later = requestIdleCallback(() => {
      sync()
        .catch(() => {})
        .then(checkNotices)
        .catch(() => {});
    });
    return () => cancelIdleCallback(later);
  }, []);
  useEffect(() => {
    let stop = () => {};
    const later = requestIdleCallback(() => {
      stop = watchPlayer();
    });
    return () => {
      cancelIdleCallback(later);
      stop();
    };
  }, []);
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <ThemeProvider book={book}>
        <Screens />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

function Screens() {
  const colors = useColors();
  const theme = {
    ...DefaultTheme,
    dark: colors.dark,
    colors: {
      ...DefaultTheme.colors,
      primary: colors.primary,
      background: colors.background,
      card: colors.background,
      text: colors.text,
      border: colors.border,
    },
  };
  return (
    <>
      <SystemBars light={useIsDark()} />
      <NavigationContainer linking={linking} ref={navigationRef} theme={theme}>
        <Stack.Navigator screenOptions={{ headerShown: false, animation: useStill() ? 'none' : 'fade_from_bottom' }}>
          <Stack.Screen name="Tabs" component={TabsScreen} />
          {/* Loaded the first time they're opened, so they cost a launch nothing. */}
          <Stack.Screen
            name="Player"
            getComponent={() => require('./src/screens/Player').PlayerScreen}
            options={MOVES_ITSELF}
          />
          <Stack.Screen
            name="Reader"
            getComponent={() => require('./src/screens/Reader').ReaderScreen}
            options={MOVES_ITSELF}
          />
          <Stack.Screen
            name="OnlineReader"
            getComponent={() => require('./src/screens/OnlineReader').OnlineReaderScreen}
            options={MOVES_ITSELF}
          />
          <Stack.Screen name="Web" getComponent={() => require('./src/screens/Web').WebScreen} />
          <Stack.Screen
            name="Description"
            getComponent={() => require('./src/screens/Description').DescriptionScreen}
          />
          <Stack.Screen name="Profile" getComponent={() => require('./src/screens/Profile').ProfileScreen} />
          <Stack.Screen name="Login" getComponent={() => require('./src/screens/Login').LoginScreen} />
        </Stack.Navigator>
      </NavigationContainer>
      <OpeningHost />
      <Messages />
      <Notices />
      <CoverForSystem />
    </>
  );
}

function Messages() {
  const insets = useSafeAreaInsets();
  const dock = useDockHeight();
  const low = useLowMessages(s => s.low);
  return <MessageHost bottom={((!low && dock) || insets.bottom) + 12} />;
}
