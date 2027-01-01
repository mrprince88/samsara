import { useNavigation } from '@react-navigation/native';
import React, { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { describeAuthError, logIn, resetPassword, signUp } from '../state/account';
import { showMessage } from '../state/messages';
import { space } from '../theme';
import { Button, IconButton, TextButton, Txt } from '../ui/base';
import { Field } from '../ui/Field';
import { Screen, PageTop } from '../ui/screen';

const EMAIL = /^[A-Za-z0-9+_.-]+@[A-Za-z0-9.-]+$/;

export function LoginScreen() {
  const navigation = useNavigation();
  const [joining, setJoining] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  const attempt = async (work: () => Promise<unknown>, after: () => void) => {
    setBusy(true);
    setProblem('');
    try {
      await work();
      after();
    } catch (error) {
      setProblem(describeAuthError(error));
    } finally {
      setBusy(false);
    }
  };

  const submit = () => {
    const address = email.trim();
    if (!EMAIL.test(address)) return setProblem("That email address doesn't look right.");
    if (password.length <= 4) return setProblem('The password is too short.');
    return attempt(
      () => (joining ? signUp(address, password, name.trim()) : logIn(address, password)),
      () => navigation.goBack(),
    );
  };

  const forgot = () => {
    const address = email.trim();
    if (!EMAIL.test(address)) return setProblem('Enter your email first, then tap this again.');
    return attempt(
      () => resetPassword(address),
      () => showMessage(`A reset link is on its way to ${address}.`),
    );
  };

  return (
    <Screen glow={340}>
      <PageTop close title={joining ? 'Create an account' : 'Log in'} />
      <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
        <Txt tone="muted">Your bookmarks and the books you've opened follow you to every device you log in on.</Txt>
        {joining ? (
          <Field autoComplete="name" label="Name" onChangeText={setName} testID="login_name" value={name} />
        ) : null}
        <Field
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          label="Email"
          onChangeText={setEmail}
          testID="login_email"
          value={email}
        />
        <Field
          autoCapitalize="none"
          autoComplete={joining ? 'new-password' : 'current-password'}
          label="Password"
          onChangeText={setPassword}
          onSubmitEditing={submit}
          right={
            <IconButton
              name={visible ? 'eye_off' : 'eye'}
              label={visible ? 'Hide password' : 'Show password'}
              onPress={() => setVisible(!visible)}
              testID="login_reveal"
            />
          }
          secureTextEntry={!visible}
          testID="login_password"
          value={password}
        />
        {problem ? (
          <Txt accessibilityLiveRegion="polite" tone="danger" testID="login_problem">
            {problem}
          </Txt>
        ) : null}
        <Button title={joining ? 'Create account' : 'Log in'} loading={busy} onPress={submit} testID="login_submit" />
        <View style={styles.links}>
          <TextButton
            title={joining ? 'I have an account' : 'Create an account'}
            onPress={() => {
              setJoining(!joining);
              setProblem('');
            }}
            testID="login_switch"
          />
          {joining ? null : <TextButton title="Forgot password?" tone="muted" onPress={forgot} testID="login_forgot" />}
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: {
    paddingHorizontal: space.l,
    paddingVertical: space.m,
    gap: space.l,
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
  },
  links: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    marginHorizontal: -space.m,
  },
});
