import type { Group } from '@altair/contract';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import type { Api } from '../api.ts';
import { color, font, space } from '../theme.ts';
import { Avatar, Button, Card, Header, Icon, Loading, Problem, Row, styles } from '../ui.tsx';
import { useLoad } from '../use-load.ts';

export function Profile({ api, onGroup, onSignOut }: {
  api: Api; onGroup: (group: Group) => void; onSignOut: () => void;
}) {
  const { state, reload } = useLoad(async () => {
    const [me, groups] = await Promise.all([api.me(), api.myGroups()]);
    return { me, groups };
  }, [api]);
  // Outside the loaded part, so signing out works even when loading doesn't.
  const signOut = <Button kind="secondary" icon="log-out-outline" title="Sign out" onPress={onSignOut} />;

  if (state.status !== 'ready') {
    return (
      <View style={styles.screen}>
        <Header title="Profile" />
        {state.status === 'loading'
          ? <Loading label="Loading your profile..." />
          : <Problem message={state.message} retry={reload} />}
        <View style={{ padding: space.l }}>{signOut}</View>
      </View>
    );
  }

  const { me, groups } = state.data;
  return (
    <View style={styles.screen}>
      <Header title="Profile" />
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: space.s }]}
        refreshControl={<RefreshControl refreshing={state.refreshing} onRefresh={reload} tintColor={color.accent} />}>
        <Card style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Avatar name={me.name} />
          <View style={{ flex: 1 }}>
            <Text style={font.heading}>{me.name}</Text>
            <Text style={font.small}>{me.email}</Text>
          </View>
        </Card>
        <Card>
          <Text accessibilityRole="header" style={font.heading}>
            {groups.length === 1 ? 'My walking group' : 'My walking groups'}
          </Text>
          {groups.length === 0 && <Text style={font.small}>You're not in any walking groups yet.</Text>}
          {groups.map((g) => (
            <Pressable key={g.id} accessibilityRole="button" accessibilityLabel={g.name}
              accessibilityHint="Shows this group's meetups" onPress={() => onGroup(g)}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.s, opacity: pressed ? 0.6 : 1 })}>
              <View style={{ flex: 1 }}>
                <Row icon="people"><Text style={font.body}>{g.name}</Text></Row>
              </View>
              <Icon name="chevron-forward" />
            </Pressable>
          ))}
        </Card>
        {signOut}
      </ScrollView>
    </View>
  );
}
