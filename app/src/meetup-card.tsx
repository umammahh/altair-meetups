import type { MeetupSummary } from '@altair/contract';
import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { formatStart } from './format.ts';
import { color, font, space } from './theme.ts';
import { Icon, type IconName, Pill, styles } from './ui.tsx';

export function StatusPill({ meetup }: { meetup: MeetupSummary }) {
  if (meetup.status === 'cancelled') return <Pill tone="danger" icon="close-circle" label="Cancelled" />;
  if (Date.parse(meetup.startsAt) <= Date.now()) return <Pill tone="neutral" icon="time" label="Started" />;
  return <Pill icon="paw" label="Upcoming" />;
}

/** One meetup in a list. Never says where: that is only on the detail screen. */
export function MeetupCard({ meetup, groupName, pill, onOpen }: {
  meetup: MeetupSummary; groupName?: string; pill?: ReactNode; onOpen: (id: string) => void;
}) {
  return (
    <Pressable accessibilityRole="button" onPress={() => onOpen(meetup.id)}
      style={({ pressed }) => [
        styles.card, { flexDirection: 'row', alignItems: 'center' }, pressed && { opacity: 0.7 },
      ]}>
      <View style={{ flex: 1, gap: space.s }}>
        <Text style={font.heading} numberOfLines={2}>{meetup.title}</Text>
        <Line icon="calendar-outline" text={formatStart(meetup.startsAt)} />
        {!!groupName && <Line icon="people-outline" text={groupName} />}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
          <StatusPill meetup={meetup} />
          {pill}
        </View>
      </View>
      <Icon name="chevron-forward" />
    </Pressable>
  );
}

function Line({ icon, text }: { icon: IconName; text: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}>
      <Icon name={icon} size={16} tint={color.accent} />
      <Text style={[font.small, { flex: 1 }]} numberOfLines={1}>{text}</Text>
    </View>
  );
}
