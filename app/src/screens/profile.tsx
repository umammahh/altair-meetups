import { RefreshControl, ScrollView, Text, View } from 'react-native';
import type { Api } from '../api.ts';
import { color, font, space } from '../theme.ts';
import { Avatar, Button, Card, Header, Loading, Problem, styles } from '../ui.tsx';
import { useLoad } from '../use-load.ts';

export function Profile({ api, onSignOut }: { api: Api; onSignOut: () => void }) {
  const { state, reload } = useLoad(api.me, [api]);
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

  const me = state.data;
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
        {signOut}
      </ScrollView>
    </View>
  );
}
