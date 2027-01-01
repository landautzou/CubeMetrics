# The Supabase project

CubeMetrics works without a server. A Supabase project adds two things:

- **Phone camera:** the phone and the computer find each other through Supabase Realtime. The video goes straight from one to the other.
- **Accounts:** people sign in with Google, and their solves, settings and practice are the same on all of their computers. Videos stay on the computer that made them.

## Set it up once

1. Make a free project at [supabase.com](https://supabase.com/dashboard). Pick a region near you.
2. In the project, open Project Settings → API Keys. Copy the project URL (`https://….supabase.co`) and the **publishable** key. Never use the secret key: everything in the site can be read by its visitors.
3. In Project Settings → Realtime, leave "Allow public access" on. The phone and the computer join a channel whose name is a random 22-letter code.
4. Open the SQL Editor, paste all of [`supabase/schema.sql`](../supabase/schema.sql) and run it. This makes the tables, and the rules that let people see only their own rows. Do this **before** step 6, so no one can sign in without them.
5. Turn on Google sign-in:
   1. In the [Google Cloud console](https://console.cloud.google.com/auth/overview), make a project and fill in the consent screen. Choose External. The privacy page is `https://landautzou.github.io/CubeMetrics/privacy.html`. No extra permissions (scopes) are needed.
   2. Under Clients, make an OAuth client of type "Web application". As the authorized redirect URI, use `https://<your project>.supabase.co/auth/v1/callback`.
   3. In Supabase, open Authentication → Sign In / Providers → Google, turn it on, and paste the client ID and client secret there. The secret goes nowhere else.
   4. In Supabase, open Authentication → URL Configuration. Set the Site URL to `https://landautzou.github.io/CubeMetrics/`, and add the same address under Redirect URLs. To try it on your own computer, also add `http://localhost:5173/`.
   5. In the Google Cloud console, publish the app (Audience → Publish app). Until then only the test users you list can sign in.
6. On GitHub, open the repository's Settings → Secrets and variables → Actions → Variables, and add:
   - `SUPABASE_URL`: the project URL
   - `SUPABASE_KEY`: the publishable key
7. Run the `pages` workflow again (Actions → pages → Run workflow).

To use it on your own computer, put the same two values in a file called `.env.local`, which git ignores:

```
VITE_SUPABASE_URL=https://….supabase.co
VITE_SUPABASE_KEY=sb_publishable_…
```

A phone only gives its camera to a page with `https`, so test the phone page on the live site, not on `localhost`.

## Good to know

- Supabase pauses a free project after about a week without use. The app then says "Not synced", keeps timing, and catches up once you press Restore in the Supabase dashboard.
- If `schema.sql` changes, run it again. It keeps the data that is there.

## How syncing works

Each solve is one row, found by its date, time and scramble. The database gives every change the next number, and a computer asks for all changes after the last number it saw.

- **Two computers changed the same solve:** the one that syncs last wins, but an analysis is never replaced by "no analysis".
- **Deleting:** a deleted solve stays as an empty row, so the other computers delete it too. Only the Delete button does this. If a browser loses its data, it fetches everything again.
- **First sync:** solves on that computer are joined with the ones in the account, after a full backup is saved to Downloads. The account's settings replace the computer's.
