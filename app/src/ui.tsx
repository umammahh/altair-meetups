import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps, ReactNode } from 'react';
import {
  ActivityIndicator, Pressable, type StyleProp, StyleSheet, Text, TextInput, type TextInputProps,
  View, type ViewStyle,
} from 'react-native';
import { initials } from './format.ts';
import { color, font, radius, space } from './theme.ts';

export type IconName = ComponentProps<typeof Ionicons>['name'];

export function Icon({ name, size = 20, tint = color.muted }: { name: IconName; size?: number; tint?: string }) {
  // Decorative: the text or button beside it says the same thing.
  return <Ionicons name={name} size={size} color={tint} accessible={false} />;
}

export function Button({ title, onPress, disabled, busy, icon, kind = 'primary' }: {
  title: string; onPress: () => void; disabled?: boolean; busy?: boolean; icon?: IconName;
  kind?: 'primary' | 'secondary' | 'plain' | 'danger';
}) {
  const tint = { primary: color.onAccent, secondary: color.accent, plain: color.accent, danger: color.danger }[kind];
  const off = !!disabled || !!busy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: off, busy: !!busy }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => [styles.button, buttonKinds[kind], { opacity: pressed ? 0.7 : off ? 0.55 : 1 }]}
    >
      {busy ? <ActivityIndicator color={tint} /> : icon && <Icon name={icon} tint={tint} />}
      <Text style={[font.strong, { color: tint }]}>{title}</Text>
    </Pressable>
  );
}

export function IconButton({ icon, label, onPress, disabled, floating, bare, primary, danger }: {
  icon: IconName; label: string; onPress: () => void; disabled?: boolean;
  floating?: boolean; bare?: boolean; primary?: boolean; danger?: boolean;
}) {
  const tint = primary ? color.onAccent : danger ? color.danger : bare ? color.muted : color.text;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={space.xs}
      disabled={!!disabled} accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => [styles.iconButton, floating && styles.floating, bare && styles.bare, primary && styles.primary, (pressed || disabled) && { opacity: 0.6 }]}>
      <Icon name={icon} size={bare ? 20 : 24} tint={tint} />
    </Pressable>
  );
}

export function Header({ title, left, right }: { title: string; left?: ReactNode; right?: ReactNode }) {
  return (
    <View style={styles.header}>
      {left}
      {title ? <Text accessibilityRole="header" style={[font.title, { flex: 1 }]}>{title}</Text> : null}
      {right}
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Row({ icon, children }: { icon: IconName; children: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}>
      <View style={styles.rowIcon}><Icon name={icon} tint={color.accent} /></View>
      <View style={{ flex: 1 }}>{children}</View>
    </View>
  );
}

export function Pill({ icon, label, tone = 'accent' }: {
  icon?: IconName; label: string; tone?: 'accent' | 'neutral' | 'danger';
}) {
  const [background, tint] = {
    accent: [color.accentSoft, color.accent],
    neutral: [color.border, color.text],
    danger: [color.dangerSoft, color.danger],
  }[tone] as [string, string];
  return (
    <View style={[styles.pill, { backgroundColor: background }]}>
      {icon && <Icon name={icon} size={14} tint={tint} />}
      <Text style={[font.label, { color: tint }]}>{label}</Text>
    </View>
  );
}

export function Avatar({ name }: { name: string }) {
  return (
    <View style={styles.avatar} accessible={false}>
      <Text style={[font.label, { color: color.accent }]}>{initials(name)}</Text>
    </View>
  );
}

export function EmptyState({ icon, title, text, children }: {
  icon: IconName; title: string; text?: string; children?: ReactNode;
}) {
  return (
    <View style={styles.empty}>
      <View style={styles.emptyIcon}><Icon name={icon} size={28} tint={color.accent} /></View>
      <Text style={[font.heading, { textAlign: 'center' }]}>{title}</Text>
      {!!text && <Text style={[font.small, { textAlign: 'center' }]}>{text}</Text>}
      {children}
    </View>
  );
}

export function Loading({ label = 'Loading...' }: { label?: string }) {
  return (
    <View style={styles.center}>
      <ActivityIndicator color={color.accent} />
      <Text style={font.small}>{label}</Text>
    </View>
  );
}

export function Problem({ message, retry }: { message: string; retry: () => void }) {
  return (
    <View style={styles.center}>
      <EmptyState icon="cloud-offline-outline" title="That didn't work" text={message}>
        <View style={{ marginTop: space.s }}>
          <Button kind="secondary" icon="refresh" title="Try again" onPress={retry} />
        </View>
      </EmptyState>
    </View>
  );
}

export function Notice({ message }: { message: string }) {
  return (
    <View style={styles.noticeBox} accessibilityLiveRegion="polite">
      <Icon name="alert-circle" tint={color.danger} />
      <Text style={[font.body, { flex: 1, color: color.danger }]}>{message}</Text>
    </View>
  );
}

export function Field({ label, hint, error, icon, right, style, ...input }: TextInputProps & {
  label: string; hint?: string; error?: string | undefined; icon?: IconName; right?: ReactNode;
}) {
  return (
    <View style={{ gap: space.xs }}>
      <Text style={font.label}>{label}</Text>
      <View style={[styles.input, !!error && { borderColor: color.danger }]}>
        {icon && <Icon name={icon} />}
        <TextInput accessibilityLabel={label} placeholderTextColor={color.muted}
          style={[font.body, { lineHeight: undefined, flex: 1, paddingVertical: space.m }, style]} {...input} />
        {right}
      </View>
      <FieldError message={error} />
      {!!hint && <Text style={font.small}>{hint}</Text>}
    </View>
  );
}

export function FieldError({ message }: { message: string | undefined }) {
  return message ? <Text style={[font.small, { color: color.danger }]}>{message}</Text> : null;
}

const buttonKinds = StyleSheet.create({
  primary: { backgroundColor: color.accent },
  secondary: { backgroundColor: color.accentSoft },
  plain: { paddingHorizontal: 0 },
  danger: { backgroundColor: color.dangerSoft },
});

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.background },
  content: { padding: space.l, gap: space.l },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl, gap: space.m },
  header: {
    flexDirection: 'row', alignItems: 'center', gap: space.s, minHeight: 52, paddingHorizontal: space.l,
  },
  card: {
    backgroundColor: color.surface, borderRadius: radius.m, borderWidth: 1, borderColor: color.border,
    padding: space.l, gap: space.m,
  },
  button: {
    minHeight: 50, borderRadius: radius.m, paddingHorizontal: space.l, flexDirection: 'row',
    alignItems: 'center', justifyContent: 'center', gap: space.s,
  },
  iconButton: {
    width: 44, height: 44, borderRadius: radius.round, alignItems: 'center', justifyContent: 'center',
    backgroundColor: color.surface, borderWidth: 1, borderColor: color.border,
  },
  primary: { backgroundColor: color.accent, borderWidth: 0 },
  bare: { backgroundColor: 'transparent', borderWidth: 0 },
  floating: { shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 3 },
  rowIcon: {
    width: 40, height: 40, borderRadius: radius.s, alignItems: 'center', justifyContent: 'center',
    backgroundColor: color.accentSoft,
  },
  pill: {
    flexDirection: 'row', alignItems: 'center', gap: space.xs, alignSelf: 'flex-start',
    borderRadius: radius.round, paddingHorizontal: 10, paddingVertical: space.xs,
  },
  avatar: {
    width: 40, height: 40, borderRadius: radius.round, alignItems: 'center', justifyContent: 'center',
    backgroundColor: color.accentSoft,
  },
  empty: { alignItems: 'center', gap: space.s, paddingVertical: space.l },
  emptyIcon: {
    width: 60, height: 60, borderRadius: radius.round, alignItems: 'center', justifyContent: 'center',
    backgroundColor: color.accentSoft,
  },
  noticeBox: {
    flexDirection: 'row', alignItems: 'center', gap: space.s, padding: space.m,
    borderRadius: radius.m, backgroundColor: color.dangerSoft,
  },
  input: {
    flexDirection: 'row', alignItems: 'center', gap: space.s, minHeight: 50, paddingHorizontal: space.m,
    borderWidth: 1, borderColor: color.border, borderRadius: radius.m, backgroundColor: color.surface,
  },
  map: { height: 220, borderRadius: radius.s, overflow: 'hidden' },
});
