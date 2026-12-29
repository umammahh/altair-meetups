# Note

Draft. Filled in as the build goes; finished in Part 3.

## Assumptions where the spec is silent

- A creator can still cancel a meetup after it has started.
- Someone who leaves a group loses access to its meetups and disappears from their attendee lists. If they rejoin, their old RSVP counts again.
- The same applies to a creator who leaves: they can't see or cancel the meetup, and nobody else can cancel it in the app. Only the database owner could. A real product would need a group admin or a handover.
- Withdrawing is allowed after the start as well as after a cancel. Withdrawing returns a member to the approximate area.
- Creators may RSVP to their own meetup but aren't added automatically.

## Known limits

- The write server checks a session token's signature and expiry, not whether the user has since signed out. A token copied before sign-out keeps working until it expires, up to an hour. Group membership is still checked on every request. Asking Supabase Auth about each token would close the gap, at the cost of an extra call per write.
- People stay signed in until they sign out. Only the access and refresh tokens are saved, in the iPhone's Keychain, readable only while the phone is unlocked and never copied to a backup. iOS can keep Keychain items after an app is deleted, so signing out, not deleting the app, is what removes them.
- After withdrawing, the app no longer holds the exact spot. When iOS actually wipes that memory is up to iOS, and the map may keep background images of the area.
