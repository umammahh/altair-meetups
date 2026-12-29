import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState } from 'react';
import { Image, Keyboard, ScrollView, type ScrollViewInstance, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { SessionManager } from '../session.ts';
import { color, font, space } from '../theme.ts';
import { Button, Field, IconButton, Notice, styles } from '../ui.tsx';

export function SignIn({ manager, message }: { manager: SessionManager; message: string | null }) {
  const insets = useSafeAreaInsets();
  // A share of the screen, so the button stays on screen on small phones.
  const photoHeight = Math.round(useWindowDimensions().height * 0.38);
  const scroll = useRef<ScrollViewInstance>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(message);
  const ready = !!email.trim() && !!password && !busy;

  // Lift the whole form above the keyboard, not just the field being typed in.
  const showForm = () => scroll.current?.scrollToEnd({ animated: true });
  useEffect(() => {
    const listener = Keyboard.addListener('keyboardDidShow', showForm);
    return () => listener.remove();
  }, []);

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
    <ScrollView ref={scroll} style={styles.screen} contentContainerStyle={{ flexGrow: 1, paddingBottom: insets.bottom }}
      keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets bounces={false}
      onContentSizeChange={() => { if (Keyboard.isVisible()) showForm(); }}>
      {/* Photo credit: see README.md */}
      <View style={{ height: photoHeight }}>
        <Image source={require('../../assets/photos/evening-walk.jpg')} style={{ width: '100%', height: '100%' }} resizeMode="cover"
          accessibilityLabel="A person walking their dog down a country path at sunset" />
        <LinearGradient colors={fade} locations={[0, 0.35, 0.7, 1]} style={local.fade} pointerEvents="none" />
      </View>
      <View style={local.form}>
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

// The background colour, from clear to solid.
const fade = [`${color.background}00`, `${color.background}66`, `${color.background}D9`, color.background] as const;

const local = StyleSheet.create({
  // Only the path below their feet, which end 78% of the way down the photo.
  // One point past the photo's edge, so no thin line shows there.
  fade: { position: 'absolute', left: 0, right: 0, bottom: -1, height: '21%' },
  form: {
    gap: space.xxl, paddingHorizontal: space.xl, paddingBottom: space.xl,
    width: '100%', maxWidth: 480, alignSelf: 'center',
  },
});
