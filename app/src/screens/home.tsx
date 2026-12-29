import { RefreshControl, ScrollView, Text, View } from 'react-native';
import type { Api } from '../api.ts';
import { MeetupCard } from '../meetup-card.tsx';
import { homeLists } from '../meetup-lists.ts';
import { color, font, space } from '../theme.ts';
import { Button, Card, EmptyState, Header, Loading, Pill, Problem, styles } from '../ui.tsx';
import { useLoad } from '../use-load.ts';

export function Home({ api, userId, onOpen, onBrowse }: {
  api: Api; userId: string; onOpen: (meetupId: string) => void; onBrowse: () => void;
}) {
  const { state, reload } = useLoad(api.upcoming, [api]);
  if (state.status !== 'ready') {
    return (
      <View style={styles.screen}>
        <Header title="Home" />
        {state.status === 'loading'
          ? <Loading label="Loading your walks..." />
          : <Problem message={state.message} retry={reload} />}
      </View>
    );
  }

  const { next, later } = homeLists(state.data, userId);
  return (
    <View style={styles.screen}>
      <Header title="Home" />
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: space.s }]}
        refreshControl={<RefreshControl refreshing={state.refreshing} onRefresh={reload} tintColor={color.accent} />}>
        <Text accessibilityRole="header" style={font.heading}>Your next meetup</Text>
        {next ? (
          <MeetupCard meetup={next} groupName={next.groupName} onOpen={onOpen}
            pill={<MinePill going={next.going} />} />
        ) : (
          <Card>
            <EmptyState icon="paw-outline" title="No walk planned yet"
              text="RSVP to a meetup and it will show up here.">
              <View style={{ marginTop: space.s }}>
                <Button small kind="secondary" title="See meetups" onPress={onBrowse} />
              </View>
            </EmptyState>
          </Card>
        )}

        <View style={{ marginTop: space.s }}>
          <Text accessibilityRole="header" style={font.heading}>Coming up in your groups</Text>
        </View>
        {later.length === 0 && (
          <Text style={font.small}>{next ? 'Nothing else is planned yet.' : 'Nothing is planned yet.'}</Text>
        )}
        {later.map((m) => (
          <MeetupCard key={m.id} meetup={m} groupName={m.groupName} onOpen={onOpen}
            pill={(m.going || m.createdBy === userId) && <MinePill going={m.going} />} />
        ))}
      </ScrollView>
    </View>
  );
}

function MinePill({ going }: { going: boolean }) {
  return going
    ? <Pill tone="neutral" icon="checkmark" label="You RSVP'd" />
    : <Pill tone="neutral" icon="create-outline" label="You created this" />;
}
