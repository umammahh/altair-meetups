import { useState } from 'react';
import { ScrollView, Text } from 'react-native';
import type { SessionManager } from '../session.ts';
import { Button, Field, Header, styles } from '../ui.tsx';

export function SignIn({ manager, message }: { manager: SessionManager; message: string | null }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(message);

  const submit = async () => {
    setBusy(true);
    setError(null);
    const problem = await manager.signIn(email, password);
    // On success this screen has already been replaced.
    setError(problem);
    setBusy(false);
  };

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Header title="Sign in" />
      <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none"
        autoCorrect={false} keyboardType="email-address" textContentType="username" editable={!busy} />
      <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry
        textContentType="password" editable={!busy} onSubmitEditing={submit} />
      {!!error && <Text accessibilityLiveRegion="polite" style={styles.notice}>{error}</Text>}
      <Button title={busy ? 'Signing in...' : 'Sign in'} onPress={submit}
        disabled={busy || !email.trim() || !password} />
    </ScrollView>
  );
}
