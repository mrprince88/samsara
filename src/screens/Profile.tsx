import { useFocusEffect, useNavigation } from '@react-navigation/native';
import React, { useCallback, useState } from 'react';
import { AppState, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { APP_VERSION } from '../config';
import { Device } from '../native';
import type { Nav } from '../nav/types';
import { accountsEnabled, logOut, useAccount, useSignedIn } from '../state/account';
import { useHighlightExport } from '../state/exporting';
import { showMessage } from '../state/messages';
import { setPrefs, usePrefs, type ThemeChoice } from '../state/prefs';
import { radius, space, useColors } from '../theme';
import { Button, Icon, Segmented, Toggle, Txt } from '../ui/base';
import type { IconName } from '../ui/icons';
import { Press } from '../ui/motion';
import { Dialog } from '../ui/overlay';
import { Screen, TopBar } from '../ui/screen';

const THEMES: { value: ThemeChoice; title: string; testID: string }[] = [
  { value: 'system', title: 'Device', testID: 'theme_system' },
  { value: 'light', title: 'Light', testID: 'theme_light' },
  { value: 'dark', title: 'Dark', testID: 'theme_dark' },
];

export function ProfileScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const colors = useColors();
  const { appearance, hideAdult } = usePrefs();
  const signedIn = useSignedIn();
  const session = useAccount(s => s.session);
  const { about, save, asking, question, answer } = useHighlightExport();
  const [notifications, setNotifications] = useState(() => Device.notificationsEnabled());

  useFocusEffect(
    useCallback(() => {
      // They may come back from the system's settings with it switched on.
      const watch = AppState.addEventListener('change', state => {
        if (state === 'active') setNotifications(Device.notificationsEnabled());
      });
      return () => watch.remove();
    }, []),
  );

  return (
    <Screen glow={340}>
      <TopBar close title="Settings" />
      <ScrollView
        contentContainerStyle={[styles.page, { paddingBottom: insets.bottom + space.l }]}
        keyboardShouldPersistTaps="handled"
      >
        {signedIn ? (
          <View style={styles.person}>
            <Txt kind="display">{session?.name || 'Hello'}</Txt>
            <Txt tone="muted">{session?.email}</Txt>
          </View>
        ) : accountsEnabled ? (
          <View style={styles.person}>
            <Txt tone="muted">Log in to keep your favourites and the books you've opened on every device.</Txt>
            <Button title="Log in" onPress={() => navigation.navigate('Login')} testID="log_in" />
          </View>
        ) : null}
        <View style={[styles.appearance, { backgroundColor: colors.surface }]}>
          <Txt accessibilityRole="header" kind="item">
            Appearance
          </Txt>
          <Segmented
            onCard
            label="Appearance"
            options={THEMES}
            value={appearance}
            onChange={choice => setPrefs({ appearance: choice })}
          />
        </View>
        {notifications ? null : (
          <Row
            icon="bell"
            title="Notifications are off"
            text="Turn them on to follow downloads from outside the app."
            onPress={() => Device.openNotificationSettings()}
            testID="notifications"
          />
        )}
        <Row
          icon="shield"
          title="Safe mode"
          text="Leaves out books marked as unsuitable for some readers."
          onPress={() => setPrefs({ hideAdult: !hideAdult })}
          checked={hideAdult}
          testID="hide_adult"
        />
        <Row icon="pen" title="Export highlights" text={about} onPress={save} testID="export_highlights" />
        {signedIn ? (
          <Row
            icon="logout"
            title="Log out"
            onPress={() => {
              logOut().then(
                () => navigation.goBack(),
                () => showMessage("You're offline. Log out once your latest changes have been saved."),
              );
            }}
            testID="log_out"
          />
        ) : null}
        <Txt kind="label" tone="muted" style={styles.version}>
          Samsara {APP_VERSION}. Books and recordings come from the Internet Archive.
        </Txt>
      </ScrollView>
      <Dialog
        visible={asking}
        title={question?.title ?? ''}
        text={question?.text}
        confirm="Replace"
        onConfirm={() => answer(true)}
        cancel={question?.keep}
        onCancel={() => answer(false)}
        danger
      />
    </Screen>
  );
}

function Row({
  icon,
  title,
  text,
  onPress,
  checked,
  testID,
}: {
  icon: IconName;
  title: string;
  text?: string;
  onPress: () => void;
  /** Given for a row that is a switch. */
  checked?: boolean;
  testID?: string;
}) {
  const colors = useColors();
  const isSwitch = checked !== undefined;
  return (
    <Press
      accessibilityLabel={text ? `${title}. ${text}` : title}
      accessibilityRole={isSwitch ? 'switch' : 'button'}
      accessibilityState={isSwitch ? { checked } : undefined}
      onPress={onPress}
      shrink={0.98}
      style={[styles.row, { backgroundColor: colors.surface }]}
      testID={testID}
    >
      <View style={[styles.rowIcon, { backgroundColor: colors.primarySoft }]}>
        <Icon name={icon} size={20} color={colors.onPrimarySoft} />
      </View>
      <View style={styles.rowText}>
        <Txt kind="item">{title}</Txt>
        {text ? (
          <Txt kind="label" tone="muted">
            {text}
          </Txt>
        ) : null}
      </View>
      {isSwitch ? <Toggle on={checked} /> : null}
    </Press>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: space.gutter, gap: space.m, width: '100%', maxWidth: 640, alignSelf: 'center' },
  person: { paddingVertical: space.s, gap: space.m },
  appearance: { borderRadius: radius.l, padding: space.gutter, gap: space.m },
  row: {
    borderRadius: radius.l,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.gutter,
    paddingHorizontal: space.gutter,
    paddingVertical: space.m,
    minHeight: 68,
  },
  rowIcon: { width: 42, height: 42, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  rowText: { flex: 1, gap: 2 },
  version: { paddingHorizontal: space.gutter, paddingTop: space.s, textAlign: 'center' },
});
