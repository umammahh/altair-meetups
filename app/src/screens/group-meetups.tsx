import type { Group } from '@altair/contract';
import { useState } from 'react';
import { Pressable, RefreshControl, SectionList, Text, View } from 'react-native';
import type { Api } from '../api.ts';
import { MeetupCard } from '../meetup-card.tsx';
import { groupLists } from '../meetup-lists.ts';
import { color, font, space } from '../theme.ts';
import { Card, EmptyState, Header, Icon, IconButton, Loading, Problem, Row, styles } from '../ui.tsx';
import { useLoad } from '../use-load.ts';

export function GroupMeetups({ api, userId, groupId, onGroup, onOpen, onCreate }: {
  api: Api;
  userId: string;
  groupId: string | null;
  onGroup: (id: string) => void;
  onOpen: (meetupId: string, group: Group) => void;
  onCreate: (group: Group) => void;
}) {
  const { state, reload } = useLoad(api.myGroups, [api]);
  const groups = state.status === 'ready' ? state.data : [];
  const group = groups.find((g) => g.id === groupId) ?? groups[0];

  return (
    <View style={styles.screen}>
      <Header title="Meetups"
        right={group && <IconButton primary icon="add" label="Create a meetup" onPress={() => onCreate(group)} />} />
      {state.status === 'loading' && <Loading label="Loading your groups..." />}
      {state.status === 'error' && <Problem message={state.message} retry={reload} />}
      {state.status === 'ready' && !group && (
        <View style={styles.center}>
          <EmptyState icon="people-outline" title="No walking group yet"
            text="Once you're in a walking group, its meetups will show up here." />
        </View>
      )}
      {group && (
        <>
          <View style={{ paddingHorizontal: space.l, paddingTop: space.s }}>
            <GroupSwitcher groups={groups} group={group} onGroup={onGroup} />
          </View>
          {/* A new key per group, so one group's list never shows under another. */}
          <MeetupList key={group.id} api={api} userId={userId} groupId={group.id} onOpen={(id) => onOpen(id, group)} />
        </>
      )}
    </View>
  );
}

function GroupSwitcher({ groups, group, onGroup }: {
  groups: Group[]; group: Group; onGroup: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const current = (
    <Row icon="people">
      <Text style={font.small}>Your walking group</Text>
      <Text style={font.strong}>{group.name}</Text>
    </Row>
  );
  // With one group there is nothing to switch to, so no button that does nothing.
  if (groups.length < 2) return <Card>{current}</Card>;

  return (
    <Card>
      <Pressable accessibilityRole="button" accessibilityLabel={`Your walking group: ${group.name}. Switch group`}
        accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.s, opacity: pressed ? 0.6 : 1 })}>
        <View style={{ flex: 1 }}>{current}</View>
        <Text style={[font.label, { color: color.accent }]}>{open ? 'Close' : 'Switch'}</Text>
        <Icon name={open ? 'chevron-up' : 'chevron-down'} tint={color.accent} />
      </Pressable>
      {open && (
        <View accessibilityRole="radiogroup" style={{ borderTopWidth: 1, borderColor: color.border, paddingTop: space.s }}>
          {groups.map((g) => {
            const on = g.id === group.id;
            return (
              <Pressable key={g.id} accessibilityRole="radio" accessibilityLabel={g.name}
                accessibilityState={{ checked: on }} onPress={() => { setOpen(false); onGroup(g.id); }}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.s, minHeight: 44, opacity: pressed ? 0.6 : 1 })}>
                <Text style={[on ? font.strong : font.body, { flex: 1 }]}>{g.name}</Text>
                {on && <Icon name="checkmark" tint={color.accent} />}
              </Pressable>
            );
          })}
        </View>
      )}
    </Card>
  );
}

function MeetupList({ api, userId, groupId, onOpen }: {
  api: Api; userId: string; groupId: string; onOpen: (id: string) => void;
}) {
  const { state, reload } = useLoad(() => api.groupMeetups(groupId), [api, groupId]);
  if (state.status === 'loading') return <Loading label="Loading meetups..." />;
  if (state.status === 'error') return <Problem message={state.message} retry={reload} />;

  const { coming, earlier } = groupLists(state.data);
  const sections = [{ title: 'Coming up', data: coming }, { title: 'Earlier', data: earlier }]
    .filter((s) => s.data.length > 0);
  return (
    <SectionList
      style={{ flex: 1 }}
      contentContainerStyle={[{ padding: space.l, gap: space.m }, sections.length === 0 && { flexGrow: 1 }]}
      sections={sections}
      keyExtractor={(m) => m.id}
      stickySectionHeadersEnabled={false}
      refreshControl={<RefreshControl refreshing={state.refreshing} onRefresh={reload} tintColor={color.accent} />}
      ListEmptyComponent={
        <View style={styles.center}>
          <EmptyState icon="paw-outline" title="No meetups yet" text="Tap + to plan this group's first walk." />
        </View>
      }
      renderSectionHeader={({ section }) => (
        <Text accessibilityRole="header" style={font.heading}>{section.title}</Text>
      )}
      renderItem={({ item }) => <MeetupCard meetup={item} userId={userId} onOpen={onOpen} />}
    />
  );
}
