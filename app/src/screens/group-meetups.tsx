import type { Group } from '@altair/contract';
import { FlatList, Pressable, RefreshControl, Text, View } from 'react-native';
import type { Api } from '../api.ts';
import { formatStart } from '../format.ts';
import { Button, Header, Loading, Problem, styles } from '../ui.tsx';
import { useLoad } from '../use-load.ts';

type Props = {
  api: Api;
  groupId: string | null;
  onGroup: (id: string) => void;
  onOpen: (meetupId: string) => void;
  onCreate: (group: Group) => void;
  onSignOut: () => void;
};

export function GroupMeetups({ api, groupId, onGroup, onOpen, onCreate, onSignOut }: Props) {
  const { state, reload } = useLoad(api.myGroups, [api]);
  const groups = state.status === 'ready' ? state.data : [];
  const group = groups.find((g) => g.id === groupId) ?? groups[0];

  return (
    <View style={styles.screen}>
      <Header title="Meetups" right={<Button kind="plain" title="Sign out" onPress={onSignOut} />} />
      {state.status === 'loading' && <Loading label="Loading your groups..." />}
      {state.status === 'error' && <Problem message={state.message} retry={reload} />}
      {state.status === 'ready' && !group && (
        <View style={styles.center}><Text style={styles.muted}>You're not in any walking groups yet.</Text></View>
      )}
      {group && (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16 }}>
            {groups.map((g) => (
              <Pressable key={g.id} accessibilityRole="button" accessibilityState={{ selected: g.id === group.id }}
                onPress={() => onGroup(g.id)}
                style={[styles.card, { paddingVertical: 8 }, g.id === group.id && { borderColor: '#0b57d0', backgroundColor: '#e8f0fe' }]}>
                <Text>{g.name}</Text>
              </Pressable>
            ))}
          </View>
          {/* A new key per group, so one group's list never shows under another. */}
          <MeetupList key={group.id} api={api} groupId={group.id} onOpen={onOpen} />
          <View style={{ padding: 16 }}>
            <Button title="Create a meetup" onPress={() => onCreate(group)} />
          </View>
        </>
      )}
    </View>
  );
}

function MeetupList({ api, groupId, onOpen }: { api: Api; groupId: string; onOpen: (id: string) => void }) {
  const { state, reload } = useLoad(() => api.groupMeetups(groupId), [api, groupId]);
  if (state.status === 'loading') return <Loading label="Loading meetups..." />;
  if (state.status === 'error') return <Problem message={state.message} retry={reload} />;
  return (
    <FlatList
      style={{ flex: 1 }}
      contentContainerStyle={[styles.content, state.data.length === 0 && { flexGrow: 1 }]}
      data={state.data}
      keyExtractor={(m) => m.id}
      refreshControl={<RefreshControl refreshing={state.refreshing} onRefresh={reload} />}
      ListEmptyComponent={
        <View style={styles.center}><Text style={styles.muted}>No meetups yet. Create the first one.</Text></View>
      }
      renderItem={({ item }) => (
        <Pressable accessibilityRole="button" style={styles.card} onPress={() => onOpen(item.id)}>
          <Text style={styles.cardTitle}>{item.title}</Text>
          <Text style={styles.muted}>{formatStart(item.startsAt)}</Text>
          {item.status === 'cancelled' && <Text style={styles.cancelled}>Cancelled</Text>}
        </Pressable>
      )}
    />
  );
}
