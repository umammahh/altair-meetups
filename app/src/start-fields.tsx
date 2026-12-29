import { latestStart } from '@altair/contract';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Keyboard, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatDate, formatTime } from './format.ts';
import { startOfDay, startProblem, withDate, withTime } from './start-time.ts';
import { color, font, radius, space } from './theme.ts';
import { Button, FieldError, Icon, type IconName, styles } from './ui.tsx';

type Part = 'date' | 'time';

/** Date and time as two fields. Android opens its own dialog; the iPhone picker sits in a sheet. */
export function StartFields({ value, error, onChange }: {
  value: Date; error: string | undefined; onChange: (startsAt: Date) => void;
}) {
  const insets = useSafeAreaInsets();
  const [sheet, setSheet] = useState<Part | null>(null);
  const problem = startProblem(value) ?? error;

  const settings = (part: Part) => ({
    mode: part,
    value,
    ...(part === 'date' && { minimumDate: startOfDay(new Date()), maximumDate: latestStart() }),
    onValueChange: (_: unknown, picked: Date) =>
      onChange(part === 'date' ? withDate(value, picked) : withTime(value, picked)),
  });
  const open = (part: Part) => {
    Keyboard.dismiss();
    if (Platform.OS === 'android') DateTimePickerAndroid.open({ ...settings(part), is24Hour: false });
    else setSheet(part);
  };

  return (
    <View style={{ gap: space.xs }}>
      <View style={{ flexDirection: 'row', gap: space.m }}>
        <PickerField label="Date" icon="calendar-outline" text={formatDate(value)} bad={!!problem} onPress={() => open('date')} />
        <PickerField label="Time" icon="time-outline" text={formatTime(value)} bad={!!problem} onPress={() => open('time')} />
      </View>
      <FieldError message={problem} />

      {sheet && (
        <Modal visible transparent animationType="fade" onRequestClose={() => setSheet(null)}>
          <Pressable accessibilityLabel="Close" style={local.shade} onPress={() => setSheet(null)} />
          <View style={[local.sheet, { paddingBottom: insets.bottom + space.l }]}>
            <Text accessibilityRole="header" style={font.title}>{sheet === 'date' ? 'Pick a date' : 'Pick a time'}</Text>
            <DateTimePicker {...settings(sheet)} display={sheet === 'date' ? 'inline' : 'spinner'}
              accentColor={color.accent} themeVariant="light" />
            <Button title="Done" onPress={() => setSheet(null)} />
          </View>
        </Modal>
      )}
    </View>
  );
}

function PickerField({ label, icon, text, bad, onPress }: {
  label: string; icon: IconName; text: string; bad: boolean; onPress: () => void;
}) {
  return (
    <View style={{ flex: 1, gap: space.xs }}>
      <Text style={font.label}>{label}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${text}`} accessibilityHint={`Opens the ${label.toLowerCase()} picker`}
        onPress={onPress}
        style={({ pressed }) => [styles.input, bad && { borderColor: color.danger }, pressed && { opacity: 0.6 }]}>
        <Icon name={icon} />
        <Text style={[font.body, { flex: 1 }]} numberOfLines={1} adjustsFontSizeToFit>{text}</Text>
      </Pressable>
    </View>
  );
}

const local = StyleSheet.create({
  shade: { flex: 1, backgroundColor: 'rgba(46,37,32,0.4)' },
  sheet: {
    backgroundColor: color.surface, borderTopLeftRadius: radius.l, borderTopRightRadius: radius.l,
    padding: space.l, gap: space.m,
  },
});
