import type { Group } from '@altair/contract';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { AppState, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { createApi } from './src/api.ts';
import { config } from './src/config.ts';
import { CreateMeetup } from './src/screens/create-meetup.tsx';
import { GroupMeetups } from './src/screens/group-meetups.tsx';
import { Home } from './src/screens/home.tsx';
import { MeetupDetail } from './src/screens/meetup-detail.tsx';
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
type Opened = { name: 'create'; group: Group } | { name: 'detail'; id: string };

/** Keyed by session, so signing in as someone else starts from nothing. */
function SignedIn({ session }: { session: Session }) {
  const api = useMemo(() => createApi(session), [session]);
  const [tab, setTab] = useState<Tab>('home');
  const [opened, setOpened] = useState<Opened | null>(null);
  const [groupId, setGroupId] = useState<string | null>(null);
  const back = () => setOpened(null);
  const open = (id: string) => setOpened({ name: 'detail', id });

  // One screen at a time: a screen that isn't showing holds no data.
  if (opened?.name === 'create') return <CreateMeetup api={api} group={opened.group} onCancel={back} onDone={open} />;
  if (opened?.name === 'detail') return <MeetupDetail session={session} api={api} id={opened.id} onBack={back} />;
  return (
    <View style={styles.screen}>
      {tab === 'home' && (
        <Home api={api} userId={session.userId} onOpen={open} onBrowse={() => setTab('meetups')} />
      )}
      {tab === 'meetups' && (
        <GroupMeetups api={api} groupId={groupId} onGroup={setGroupId} onOpen={open}
          onCreate={(group) => setOpened({ name: 'create', group })} />
      )}
      {tab === 'profile' && (
        <Profile api={api} onSignOut={manager.signOut}
          onGroup={(group) => { setGroupId(group.id); setTab('meetups'); }} />
      )}
      <TabBar selected={tab} onSelect={setTab} />
    </View>
  );
}
