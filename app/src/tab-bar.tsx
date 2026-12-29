import { Pressable, StyleSheet, Text, View } from 'react-native';
import { color, font, space } from './theme.ts';
import { Icon, type IconName } from './ui.tsx';

export type Tab = 'home' | 'meetups' | 'profile';
const TABS: { tab: Tab; label: string; icon: IconName; selectedIcon: IconName }[] = [
  { tab: 'home', label: 'Home', icon: 'home-outline', selectedIcon: 'home' },
  { tab: 'meetups', label: 'Meetups', icon: 'calendar-outline', selectedIcon: 'calendar' },
  { tab: 'profile', label: 'Profile', icon: 'person-circle-outline', selectedIcon: 'person-circle' },
];

export function TabBar({ selected, onSelect }: { selected: Tab; onSelect: (tab: Tab) => void }) {
  return (
    <View accessibilityRole="tablist" style={local.bar}>
      {TABS.map(({ tab, label, icon, selectedIcon }) => {
        const on = tab === selected;
        const tint = on ? color.accent : color.muted;
        return (
          <Pressable key={tab} accessibilityRole="tab" accessibilityLabel={label}
            accessibilityState={{ selected: on }} onPress={() => onSelect(tab)}
            style={({ pressed }) => [local.tab, pressed && { opacity: 0.6 }]}>
            <Icon name={on ? selectedIcon : icon} size={24} tint={tint} />
            <Text style={[font.label, { fontSize: 12, lineHeight: 16, color: tint }]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const local = StyleSheet.create({
  bar: { flexDirection: 'row', borderTopWidth: 1, borderColor: color.border },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2, minHeight: 56, paddingTop: space.xs },
});
