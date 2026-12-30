# Note

Assumptions, outside services and known limits. Run instructions, decisions, pushback and what failed are in the [README](README.md).

## Assumptions where the spec is silent

- A creator can still cancel a meetup after it has started.
- A meetup can't be edited once it has started, even to correct the title. The creator can still cancel it.
- Someone who leaves a group loses access to its meetups and disappears from their attendee lists. If they rejoin, their old RSVP counts again.
- The same applies to a creator who leaves: they can't see or cancel the meetup, and nobody else can cancel it in the app. Only the database owner could. A real product would need a group admin or a handover.
- Withdrawing is allowed after the start as well as after a cancel. Withdrawing returns a member to the approximate area.
- The creator is the meetup's host and doesn't need to RSVP. The detail screen lists them first under Going with a Host label, for everyone in the group, but no RSVP is created: attendees are people who RSVP'd, and only they are counted. The app doesn't offer the creator an RSVP button. The write server would still accept one, because a creator is also a member; they would then be counted, listed once, and able to withdraw.
- A creator who leaves the group is no longer shown as host, even to members who know them from another group, just as they disappear from the attendee list. The meetup goes on without a host, and they are shown again if they rejoin.

## Outside services

- The search boxes on the create screen send the text you typed to [Photon](https://photon.komoot.io), a free OpenStreetMap search run by komoot. It is sent only when you press search. The request also carries a generic app name, because Photon refuses Android's default one, and nothing about the member, group or meetup, but komoot, like any website, sees the phone's IP address. The app never asks for the phone's location.
- Photon needs no key or account. Its terms ask for fair use and promise no availability, so a real launch would need a paid or self-hosted search. If it is down, tapping the map and typing coordinates still work.
- Expo's own address lookup was ruled out: on Android it needs location permission. The maps themselves come from Apple on iPhone and Google on Android.

## Known limits

- The write server checks a session token's signature and expiry, not whether the user has since signed out. A token copied before sign-out keeps working until it expires, up to an hour. Group membership is still checked on every request. Asking Supabase Auth about each token would close the gap, at the cost of an extra call per write.
- People stay signed in until they sign out. Only the access and refresh tokens are saved, in the iPhone's Keychain, readable only while the phone is unlocked and never copied to a backup. iOS can keep Keychain items after an app is deleted, so signing out, not deleting the app, is what removes them.
- After withdrawing, the app no longer holds the exact spot. When iOS actually wipes that memory is up to iOS, and the map may keep background images of the area.
- The write server has no rate limiting, so a member could create meetups or RSVP and withdraw as fast as they like. Supabase limits sign-in attempts, but only per network address.
- Supabase returns at most 1000 rows per request and there is no paging. In a group with more meetups than that, the list would show the oldest 1000 and silently leave out the newest.
- Screens don't update live. Someone else's RSVP, or a cancelled meetup, shows only after reopening the screen or pulling to refresh.
- People who RSVP'd aren't notified when a meetup's title, time or meeting point changes. They see it the next time they open the meetup, so someone could go to the old place or at the old time.
- If the connection drops after the server has created a meetup but before the reply arrives, trying again creates a second one. The app warns about this, but the server doesn't detect duplicates.
- Deleting a user's account deletes every meetup they created, with its RSVPs, for the whole group.
- This setup is for local use: default Supabase passwords and plain HTTP on the local network. Production would use hosted Supabase with a strong database password, and HTTPS for both Supabase and the write server.
