import type { Group, MeetupDetail as Meetup } from '@altair/contract';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { AppState, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { createApi } from './src/api.ts';
import { config } from './src/config.ts';
import { GroupMeetups } from './src/screens/group-meetups.tsx';
import { MeetupDetail } from './src/screens/meetup-detail.tsx';
import { MeetupForm } from './src/screens/meetup-form.tsx';
import { Profile } from './src/screens/profile.tsx';
import { SignIn } from './src/screens/sign-in.tsx';
import { secureTokens } from './src/secure-tokens.ts';
import { type Session, SessionManager } from './src/session.ts';
import { type Tab, TabBar } from './src/tab-bar.tsx';
import { Button, EmptyState, Loading, styles } from './src/ui.tsx';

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
            <EmptyState icon="cloud-offline-outline" title="Can't reach the server" text="You're still signed in." />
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

/** Opened on top of a tab. Going back returns to that tab. */
type Opened =
  | { name: 'create'; group: Group }
  | { name: 'detail'; group: Group; id: string }
  | { name: 'edit'; group: Group; meetup: Meetup };

/** Keyed by session, so signing in as someone else starts from nothing. */
function SignedIn({ session }: { session: Session }) {
  const api = useMemo(() => createApi(session), [session]);
  const [tab, setTab] = useState<Tab>('meetups');
  const [opened, setOpened] = useState<Opened | null>(null);
  const [groupId, setGroupId] = useState<string | null>(null);
  const back = () => setOpened(null);
  const open = (id: string, group: Group) => setOpened({ name: 'detail', id, group });

  // One screen at a time: a screen that isn't showing holds no data.
  if (opened?.name === 'create') {
    return <MeetupForm api={api} group={opened.group} onCancel={back} onDone={(id) => open(id, opened.group)} />;
  }
  if (opened?.name === 'edit') {
    // Back to the detail screen either way; it asks the server again.
    const { group, meetup } = opened;
    return (
      <MeetupForm api={api} group={group} meetup={meetup}
        onCancel={() => open(meetup.id, group)} onDone={(id) => open(id, group)} />
    );
  }
  if (opened?.name === 'detail') {
    return (
      <MeetupDetail session={session} api={api} id={opened.id} onBack={back}
        onEdit={(meetup) => setOpened({ name: 'edit', group: opened.group, meetup })} />
    );
  }
  return (
    <View style={styles.screen}>
      {tab === 'meetups' && (
        <GroupMeetups api={api} userId={session.userId} groupId={groupId} onGroup={setGroupId} onOpen={open}
          onCreate={(group) => setOpened({ name: 'create', group })} />
      )}
      {tab === 'profile' && <Profile api={api} onSignOut={manager.signOut} />}
      <TabBar selected={tab} onSelect={setTab} />
    </View>
  );
}
