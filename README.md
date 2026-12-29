# Altair group meetups

Setup and run instructions are written in Part 3. Decisions and limits are in [NOTE.md](NOTE.md).

> **Warning: only run this on a network you trust.** Local Supabase uses default passwords and keys that anyone can look up. Its API (port 54321) and database (port 54322) can be reached by other devices on the same Wi-Fi. Anyone there could read or change everything, whatever the app's access rules say. Run `npm run db:stop` when you're done.

## Credits

- **Sign-in photo** (`app/assets/photos/evening-walk.jpg`): "Man walking dog" from rawpixel, [source page](https://www.rawpixel.com/image/5920816/man-walking-dog-free-public-domain-cc0-photo). Listed as public domain, [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/): free to use, change and share. Resaved at a smaller file size.
- **Place search**: [Photon](https://photon.komoot.io) by komoot, using data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, ODbL.
- **Icons**: [Ionicons](https://ionic.io/ionicons), MIT licence, through `@expo/vector-icons`.
