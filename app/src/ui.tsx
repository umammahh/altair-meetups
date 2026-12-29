import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, type TextInputProps, View } from 'react-native';

export function Button({ title, onPress, disabled, kind = 'primary' }: {
  title: string; onPress: () => void; disabled?: boolean; kind?: 'primary' | 'plain' | 'danger';
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button, styles[kind], (pressed || disabled) && { opacity: 0.5 },
      ]}
    >
      <Text style={[styles.buttonText, kind === 'primary' && { color: '#fff' }, kind === 'danger' && { color: '#b3261e' }]}>
        {title}
      </Text>
    </Pressable>
  );
}

export function Header({ title, left, right }: { title: string; left?: ReactNode; right?: ReactNode }) {
  return (
    <View style={styles.header}>
      {left}
      <Text accessibilityRole="header" style={styles.title} numberOfLines={2}>{title}</Text>
      {right}
    </View>
  );
}

export function Loading({ label = 'Loading...' }: { label?: string }) {
  return (
    <View style={styles.center}>
      <ActivityIndicator />
      <Text style={styles.muted}>{label}</Text>
    </View>
  );
}

export function Problem({ message, retry }: { message: string; retry: () => void }) {
  return (
    <View style={styles.center}>
      <Text style={styles.error}>{message}</Text>
      <Button title="Try again" onPress={retry} />
    </View>
  );
}

export function Field({ label, error, ...input }: TextInputProps & { label: string; error?: string | undefined }) {
  return (
    <View style={{ gap: 4 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput accessibilityLabel={label} style={[styles.input, !!error && { borderColor: '#b3261e' }]} {...input} />
      {!!error && <Text style={styles.error}>{error}</Text>}
    </View>
  );
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#fff' },
  content: { padding: 16, gap: 16 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8 },
  title: { flex: 1, fontSize: 22, fontWeight: '700' },
  label: { fontWeight: '600' },
  muted: { color: '#555' },
  error: { color: '#b3261e' },
  notice: { backgroundColor: '#fdecea', color: '#8c1d18', padding: 12, borderRadius: 8 },
  cancelled: { color: '#b3261e', fontWeight: '700' },
  input: { borderWidth: 1, borderColor: '#999', borderRadius: 8, padding: 12, fontSize: 16, color: '#000' },
  card: { borderWidth: 1, borderColor: '#ddd', borderRadius: 10, padding: 14, gap: 4 },
  cardTitle: { fontSize: 17, fontWeight: '600' },
  button: { borderRadius: 8, paddingVertical: 12, paddingHorizontal: 16, alignItems: 'center' },
  buttonText: { fontSize: 16, fontWeight: '600', color: '#0b57d0' },
  primary: { backgroundColor: '#0b57d0' },
  plain: { paddingHorizontal: 0 },
  danger: { borderWidth: 1, borderColor: '#b3261e' },
  map: { height: 280, borderRadius: 10, overflow: 'hidden' },
});

/** In the phone's own time zone, which is named so there's no doubt. */
export const formatStart = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
  });
