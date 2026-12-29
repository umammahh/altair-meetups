import type { ListedMeetup, MeetupSummary } from '@altair/contract';
import { Pressable, Text, View } from 'react-native';
import { formatStart } from './format.ts';
import { color, font, space } from './theme.ts';
import { Icon, Pill, styles } from './ui.tsx';

export function StatusPill({ meetup }: { meetup: MeetupSummary }) {
  if (meetup.status === 'cancelled') return <Pill tone="danger" icon="close-circle" label="Cancelled" />;
  if (Date.parse(meetup.startsAt) <= Date.now()) return <Pill tone="neutral" icon="time" label="Started" />;
  return <Pill icon="paw" label="Upcoming" />;
}

/** One meetup in a list. Never says where: that is only on the detail screen. */
export function MeetupCard({ meetup, userId, onOpen }: {
  meetup: ListedMeetup; userId: string; onOpen: (id: string) => void;
}) {
  return (
    <Pressable accessibilityRole="button" onPress={() => onOpen(meetup.id)}
      style={({ pressed }) => [
        styles.card, { flexDirection: 'row', alignItems: 'center' }, pressed && { opacity: 0.7 },
      ]}>
      <View style={{ flex: 1, gap: space.s }}>
        <Text style={font.heading} numberOfLines={2}>{meetup.title}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}>
          <Icon name="calendar-outline" size={16} tint={color.accent} />
          <Text style={[font.small, { flex: 1 }]} numberOfLines={1}>{formatStart(meetup.startsAt)}</Text>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
          <StatusPill meetup={meetup} />
          <MinePill meetup={meetup} userId={userId} />
        </View>
      </View>
      <Icon name="chevron-forward" />
    </Pressable>
  );
}

function MinePill({ meetup, userId }: { meetup: ListedMeetup; userId: string }) {
  if (meetup.going) {
    const over = meetup.status === 'cancelled' || Date.parse(meetup.startsAt) <= Date.now();
    return <Pill tone="neutral" icon="checkmark" label={over ? 'You were going' : 'You\'re going'} />;
  }
  if (meetup.createdBy === userId) return <Pill tone="neutral" icon="create-outline" label="You created this" />;
  return null;
}
