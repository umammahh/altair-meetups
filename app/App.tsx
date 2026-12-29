import type { Group } from '@altair/contract';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { AppState, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { createApi } from './src/api.ts';
import { config } from './src/config.ts';
import { CreateMeetup } from './src/screens/create-meetup.tsx';
import { GroupMeetups } from './src/screens/group-meetups.tsx';
import { MeetupDetail } from './src/screens/meetup-detail.tsx';
import { SignIn } from './src/screens/sign-in.tsx';
import { secureTokens } from './src/secure-tokens.ts';
import { type Session, SessionManager } from './src/session.ts';
import { Button, Loading, styles } from './src/ui.tsx';

const manager = new SessionManager(
  { ...config, fetch: (input, init) => fetch(input, init) },
  secureTokens,
);

export default function App() {
  const state = useSyncExternalStore(manager.subscribe, manager.state);

  useEffect(() => {
    void manager.restore();
    const listener = AppState.addEventListener('change', (s) => manager.setActive(s === 'active'));
    return () => listener.remove();
  }, []);

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      {/* Sign-in handles its own edges, so its photo can reach the top. */}
      <SafeAreaView style={styles.screen} edges={state.status === 'signedOut' ? [] : ['top', 'bottom']}>
        {state.status === 'restoring' && <Loading label="Connecting..." />}
        {state.status === 'offline' && (
          <View style={styles.center}>
            <Text>Can't reach the server. You're still signed in.</Text>
            <Button title="Try again" onPress={manager.restore} />
            <Button kind="plain" title="Sign out" onPress={manager.signOut} />
          </View>
        )}
        {state.status === 'signedOut' && <SignIn manager={manager} message={state.message} />}
        {state.status === 'signedIn' && <SignedIn key={state.session.key} session={state.session} />}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

type Screen = { name: 'list' } | { name: 'create'; group: Group } | { name: 'detail'; id: string };

/** Keyed by session, so signing in as someone else starts from nothing. */
function SignedIn({ session }: { session: Session }) {
  const api = useMemo(() => createApi(session), [session]);
  const [view, setView] = useState<Screen>({ name: 'list' });
  const [groupId, setGroupId] = useState<string | null>(null);
  const toList = () => setView({ name: 'list' });

  // One screen at a time: a screen that isn't showing holds no data.
  switch (view.name) {
    case 'list':
      return (
        <GroupMeetups api={api} groupId={groupId} onGroup={setGroupId}
          onOpen={(id) => setView({ name: 'detail', id })}
          onCreate={(group) => setView({ name: 'create', group })}
          onSignOut={manager.signOut} />
      );
    case 'create':
      return (
        <CreateMeetup api={api} group={view.group} onCancel={toList}
          onDone={(id) => setView({ name: 'detail', id })} />
      );
    case 'detail':
      return <MeetupDetail session={session} api={api} id={view.id} onBack={toList} />;
  }
}
