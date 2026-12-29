// Part 2 check: does the shared contract load and behave on the phone?
// Replaced by the real screens once this passes.
import {
  createMeetupRequest, endpoints, errorResponse, MEETUP_DETAIL_SELECT, meetupDetail, parseMeetupDetail,
} from '@altair/contract';
import { createClient } from '@supabase/supabase-js';
import { useEffect, useState } from 'react';
import { ScrollView, Text } from 'react-native';
import { config } from './src/config.ts';

const good = () => ({
  groupId: 'b2000000-0000-4000-8000-000000000001',
  title: '🐕'.repeat(80),
  startsAt: new Date(Date.now() + 3_600_000).toISOString(),
  meetingPoint: { placeName: 'Town Green', lat: 40, lng: -100 },
});
const refuses = (body: unknown, path: string) => {
  const result = createMeetupRequest.safeParse(body);
  if (result.success) throw new Error('accepted');
  if (!result.error.issues.some((i) => i.path.join('.') === path)) throw new Error(result.error.message);
};

const checks: [string, () => unknown][] = [
  ['accepts a valid meetup, emoji title', () => createMeetupRequest.parse(good())],
  ['refuses a past start', () => refuses({ ...good(), startsAt: '2020-01-01T00:00:00Z' }, 'startsAt')],
  ['refuses a control character', () => refuses({ ...good(), title: 'a\u0000b' }, 'title')],
  ['refuses a forged creator', () => refuses({ ...good(), createdBy: 'x' }, '')],
  ['reads real meetups through the contract', async () => {
    const supabase = createClient(config.supabaseUrl, config.publishableKey, { auth: { persistSession: false } });
    const signedIn = await supabase.auth.signInWithPassword({ email: 'riley@example.test', password: 'altair-fixture-pass' });
    if (signedIn.error) throw signedIn.error;
    const { data, error } = await supabase.from('meetups').select(MEETUP_DETAIL_SELECT);
    if (error) throw error;
    const kinds = (data as unknown[]).map((row) => meetupDetail.parse(parseMeetupDetail(row)).location.kind);
    if (!kinds.includes('exact') || !kinds.includes('approximate')) throw new Error(kinds.join());

    const { method, path } = endpoints.rsvp;
    const response = await fetch(config.apiUrl + path('00000000-0000-4000-8000-000000000000'), {
      method, headers: { Authorization: `Bearer ${signedIn.data.session.access_token}` },
    });
    const { code } = errorResponse.parse(await response.json()).error;
    if (code !== 'not_found') throw new Error(code);
  }],
];

export default function App() {
  const [lines, setLines] = useState<string[]>([]);
  useEffect(() => {
    (async () => {
      const results: string[] = [`JavaScript engine: ${'HermesInternal' in globalThis ? 'Hermes' : 'other'}`];
      for (const [name, check] of checks) {
        try {
          await check();
          results.push(`OK  ${name}`);
        } catch (e) {
          results.push(`FAILED  ${name}: ${String(e)}`);
        }
      }
      setLines(results);
      console.log(`CONTRACT CHECK\n${results.join('\n')}`); // also shows in the Expo terminal
    })();
  }, []);
  return (
    <ScrollView contentContainerStyle={{ padding: 24, paddingTop: 80, gap: 12 }}>
      <Text style={{ fontSize: 20, fontWeight: '600' }}>Shared contract check</Text>
      {lines.length === 0 ? <Text>Running...</Text> : lines.map((l) => <Text key={l}>{l}</Text>)}
    </ScrollView>
  );
}
