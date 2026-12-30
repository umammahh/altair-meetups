# Altair group meetups

Members of a neighbourhood dog-walking group can post a meetup, RSVP and see where to meet on a map. This repo holds the database (Supabase), a small write server (Node) and the app (Expo, React Native).

Assumptions, outside services and known limits are in [NOTE.md](NOTE.md).

## Run it

> **Warning: only run this on a network you trust.** Local Supabase uses default passwords and keys that anyone can look up. Its API (port 54321) and database (port 54322) can be reached by other devices on the same Wi-Fi. Anyone there could read or change everything, whatever the app's access rules say. Run `npm run db:stop` when you're done.

**You need** Node 22 (22.13 or newer), Docker running, and a phone with Expo Go for SDK 58 on the same Wi-Fi as the computer.

1. Install and start the database. This also runs the migrations, loads the seed data and writes the local `.env` files. The first run downloads Supabase's Docker images.

   ```sh
   npm install
   npm run db:start
   ```

2. Start the write server and leave it running.

   ```sh
   npm run server
   ```

3. In a second terminal, start the app and scan the QR code with the phone.

   ```sh
   npm start -w app
   ```

4. Run the tests. They only need the database.

   ```sh
   npm test
   npm run typecheck
   ```

`npm run db:reset` puts the seed data back and deletes anything you created. If the phone can't connect, check that a firewall isn't blocking ports 8081, 8787 and 54321.

### Test accounts

The password is `Altair12345$` for all of them. I changed it from the one in the original seed file and spec (`altair-fixture-pass`), so the old one no longer works.

| Sign in as | Who they are |
| --- | --- |
| `avery@example.test` | Created "Saturday morning loop" |
| `sam@example.test` | Same group, hasn't RSVP'd. Sees a circle, then the exact pin after an RSVP |
| `riley@example.test` | In both groups, RSVP'd to "Saturday morning loop" only |
| `taylor@example.test` | In no group. Sees nothing |

### Where things are

| Folder | What it holds |
| --- | --- |
| `supabase/migrations` | Tables and access rules |
| `packages/contract` | Zod schemas shared by the server and the app |
| `server` | Checks and makes every write |
| `app` | The Expo app |
| `tests` | Access, server and app logic tests, run against the real local database |

## My decisions

| Decision | Why |
| --- | --- |
| **Members see an approximate area until they RSVP.** The exact spot and place name are only for people going and the creator. | Someone who isn't going shouldn't see exactly where people will be. A rough area still tells them if it's nearby and worth going to. |
| **The area is a 750 m circle, based on 600 m squares.** Every spot in a square gives the same circle, and its centre is never the exact spot. | Smaller squares would let someone narrow the spot down to less than the spec's 300 m radius. The cost is a vaguer circle. |
| **A small Node server for writes**, not a Supabase Edge Function. | It's the simpler option, and it shares the Zod schemas with the app directly. |
| **Expo Go with `react-native-maps`.** | I've used Expo before, and it needs no account or key. |
| **The database enforces the access rules**, even if the server has a bug. | Hiding a button isn't security. The app can't write to the tables at all. |
| **Home location can't be read by the app or the server.** | Row rules hide rows, not columns, so access to those columns is removed completely. |
| **An RSVP or edit and a cancel at the same moment take turns.** | Otherwise someone could RSVP to a meetup that was just cancelled. |
| **People stay signed in**, with the session in the phone's secure storage. Signing out clears the last user's data. | Nothing should carry over to the next person. |
| **Bonus: the creator can edit a meetup** until it starts or is cancelled. | Without it, fixing a wrong time means cancelling and asking everyone to RSVP again. |
| **The creator is shown as host and doesn't RSVP.** The count is only real RSVPs. | The spec says attendees are people who RSVP'd. |

## What I'd refuse to build first

**Live location sharing.** It's the riskiest feature here: it could enable stalking and reveal where people live. I'd only build it if it's opt-in for each walk, visible only to people going, only works near the meeting point, and stops when the walk ends.

## What I'd push back on

- **An RSVP is a weak lock.** Any member can RSVP, look at the spot and withdraw. That makes looking visible, but it isn't real protection. I'd accept it for small groups. For bigger ones I'd want a private record of withdrawals, or the creator approving each RSVP.
- **A title can give the place away.** The whole group sees a title like "Meet at North gate", so hiding the place name doesn't help. For now the form warns people not to put the place in the title.

## Left out of this release

| Left out | Why |
| --- | --- |
| Live location, and the animated map bonus | See above. I chose editing a meetup as the bonus. |
| Home tab, and groups on the profile | Built, then removed. They repeated what the Meetups tab already shows. |
| Record of withdrawals, or approving RSVPs | Not needed for small groups yet. |
| Notifications | Out of scope in the spec. People who RSVP'd aren't told about an edit. |
| Live updates | Screens refresh when reopened or pulled down. |
| Group admins | If a creator leaves the group, nobody in the app can cancel their meetup. |
| Rate limits, paging and duplicate detection | Needed before a real launch, not for this slice. |

## What failed and how it was fixed

| What went wrong | How it was found | Fix |
| --- | --- | --- |
| The first circle design could give the spot away: its centre moved only when it was too close to the spot, and its squares were too small. | I asked whether the circle always contains the spot, and whether 400 m squares meet the spec. | Bigger squares, a fixed offset, and tests that the spot is always inside. |
| Withdrawing an RSVP failed, because Supabase silently ignored a permission the server needed. | Two tests failed. | Removed the permission and passed the user's ID instead. |
| A test's name claimed more than it checked about who can read home locations. | I read the test. | Renamed it and covered the missing role. |
| Some new tests still passed when the rule they covered was broken on purpose. | Breaking rules on purpose to check the tests. | Tightened those tests. |
| A type error was committed. | A later type check. The first one's output had been cut short. | Fixed, and commits now depend on the check passing. |
| Two tests failed while the app was in use. | The full test run. | Tests now create their own meetups. |
| Search looked like it did nothing. | I tried "central park" on my phone. | Search is now on the form too. It drops the pin and fills in the name. |
| The search service refused Android's default app name. | I pointed it out, and a check confirmed it. | The app sends its own generic name. |
| Titles made only of invisible characters were accepted, and too many sign-in attempts showed "can't reach the server". | I looked for edge cases. | Such titles are refused, and the message is now correct. |
| Editing the place kept the old place name, so people going saw the wrong one. | I tried it. | A search replaces the saved name but never one you typed. |

## How AI was used

I built this with Claude Code, which wrote the code and tests. I made the decisions above, reviewed each part before the next one started and checked the app on my iPhone. The app hasn't been tried on an Android phone.

## Credits

- **Sign-in photo** (`app/assets/photos/evening-walk.jpg`): "Man walking dog" from rawpixel, [source page](https://www.rawpixel.com/image/5920816/man-walking-dog-free-public-domain-cc0-photo). Listed as public domain, [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/): free to use, change and share. Resaved at a smaller file size.
- **Place search**: [Photon](https://photon.komoot.io) by komoot, using data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, ODbL.
- **Icons**: [Ionicons](https://ionic.io/ionicons), MIT licence, through `@expo/vector-icons`.
