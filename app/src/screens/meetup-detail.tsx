import { useEffect, useState, useSyncExternalStore } from 'react';
import { Alert, RefreshControl, ScrollView, Text, View } from 'react-native';
import type { Api } from '../api.ts';
import { MeetupMap } from '../meetup-map.tsx';
import { MeetupStore } from '../meetup-store.ts';
import type { Session } from '../session.ts';
import { Button, formatStart, Header, Loading, Problem, styles } from '../ui.tsx';

export function MeetupDetail({ session, api, id, onBack }: {
  session: Session; api: Api; id: string; onBack: () => void;
}) {
  const [store, setStore] = useState<MeetupStore | null>(null);
  useEffect(() => {
    const opened = new MeetupStore(session, api, id);
    setStore(opened);
    void opened.load();
    return opened.close; // leaving the screen forgets the meetup
  }, [session, api, id]);

  return (
    <View style={styles.screen}>
      {store ? <Content store={store} userId={session.userId} onBack={onBack} /> : <Loading />}
    </View>
  );
}

function Content({ store, userId, onBack }: { store: MeetupStore; userId: string; onBack: () => void }) {
  const state = useSyncExternalStore(store.subscribe, store.state);
  const back = <Button kind="plain" title="Back" onPress={onBack} />;

  if (state.status !== 'ready') {
    return (
      <>
        <Header title="Meetup" left={back} />
        {state.status === 'loading'
          ? <Loading label="Loading meetup..." />
          : <Problem message={state.message} retry={store.load} />}
      </>
    );
  }

  const { meetup, busy, notice } = state;
  const { location, attendees } = meetup;
  const cancelled = meetup.status === 'cancelled';
  const started = Date.parse(meetup.startsAt) <= Date.now();
  const going = attendees.some((a) => a.id === userId);
  // Only decides which buttons to show; the server decides who may do what.
  const isCreator = meetup.createdBy === userId;

  const confirmCancel = () =>
    Alert.alert('Cancel this meetup?', 'Everyone will see it as cancelled. This can\'t be undone.', [
      { text: 'Keep it', style: 'cancel' },
      { text: 'Cancel meetup', style: 'destructive', onPress: () => void store.cancel() },
    ]);

  return (
    <ScrollView contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={false} onRefresh={store.load} />}>
      <Header title={meetup.title} left={back} />
      <Text>{formatStart(meetup.startsAt)}</Text>
      {cancelled && <Text style={styles.cancelled}>This meetup has been cancelled</Text>}
      {!cancelled && started && <Text style={styles.muted}>This meetup has started</Text>}
      {!!notice && <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text>}

      <MeetupMap location={location} />
      <Text style={location.kind === 'exact' ? styles.label : styles.muted}>
        {location.kind === 'exact'
          ? location.placeName
          : 'Approximate area. ' + (cancelled || started
            ? 'The exact spot is only shown to people who RSVP\'d.'
            : 'RSVP to see the exact spot.')}
      </Text>

      {!going && !cancelled && !started && (
        <Button title={busy ? 'Please wait...' : 'RSVP'} onPress={store.rsvp} disabled={busy} />
      )}
      {going && (
        <Button kind="plain" title={busy ? 'Please wait...' : 'Withdraw my RSVP'} onPress={store.withdraw} disabled={busy} />
      )}

      <View style={{ gap: 4 }}>
        <Text style={styles.label}>Going ({attendees.length})</Text>
        {attendees.length === 0 && <Text style={styles.muted}>Nobody yet.</Text>}
        {attendees.map((a) => <Text key={a.id}>{a.displayName}{a.id === userId ? ' (you)' : ''}</Text>)}
      </View>

      {isCreator && !cancelled && (
        <Button kind="danger" title="Cancel meetup" onPress={confirmCancel} disabled={busy} />
      )}
    </ScrollView>
  );
}
