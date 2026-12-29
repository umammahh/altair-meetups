import { useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { SessionManager } from '../session.ts';
import { color, font, radius, space } from '../theme.ts';
import { Button, Field, IconButton, Notice, styles } from '../ui.tsx';

export function SignIn({ manager, message }: { manager: SessionManager; message: string | null }) {
  const insets = useSafeAreaInsets();
  // Shorter on small phones, so the button stays on screen.
  const photoHeight = Math.min(320, useWindowDimensions().height * 0.32);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(message);
  const ready = !!email.trim() && !!password && !busy;

  const submit = async () => {
    if (!ready) return;
    setBusy(true);
    setError(null);
    const problem = await manager.signIn(email, password);
    // On success this screen has already been replaced.
    setError(problem);
    setBusy(false);
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ flexGrow: 1, paddingBottom: insets.bottom }}
      keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets bounces={false}>
      {/* Photo credit: see README.md */}
      <Image source={require('../../assets/photos/evening-walk.jpg')} style={{ width: '100%', height: photoHeight }} resizeMode="cover"
        accessibilityLabel="A person walking their dog down a country path at sunset" />
      <View style={local.sheet}>
        <View style={{ alignItems: 'center', gap: space.xs }}>
          <Text accessibilityRole="header" style={font.display}>Altair</Text>
          <Text style={[font.body, { color: color.muted, textAlign: 'center' }]}>
            Dog walks with your neighbours
          </Text>
        </View>
        <View style={{ gap: space.l }}>
          <Field label="Email" icon="mail-outline" value={email} onChangeText={setEmail} autoCapitalize="none"
            autoCorrect={false} keyboardType="email-address" textContentType="username" editable={!busy} />
          <Field label="Password" icon="lock-closed-outline" value={password} onChangeText={setPassword}
            secureTextEntry={!shown} autoCapitalize="none" autoCorrect={false} textContentType="password"
            editable={!busy} onSubmitEditing={submit} returnKeyType="go"
            right={
              <View style={{ marginRight: -space.s }}>
                <IconButton bare icon={shown ? 'eye-off-outline' : 'eye-outline'}
                  label={shown ? 'Hide password' : 'Show password'} onPress={() => setShown(!shown)} />
              </View>
            } />
          {!!error && <Notice message={error} />}
          <Button title={busy ? 'Signing in' : 'Sign in'} onPress={submit} busy={busy} disabled={!ready} />
        </View>
      </View>
    </ScrollView>
  );
}

const local = StyleSheet.create({
  // Overlaps the photo, and centres its contents in whatever space is left.
  sheet: {
    flexGrow: 1, justifyContent: 'center', gap: space.xl, marginTop: -radius.l, padding: space.xl,
    borderTopLeftRadius: radius.l, borderTopRightRadius: radius.l, backgroundColor: color.background,
    width: '100%', maxWidth: 480, alignSelf: 'center',
  },
});
