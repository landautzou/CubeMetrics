# The Supabase project

CubeMetrics works without a server. A Supabase project adds one thing so far:

- **Phone camera:** the phone and the computer find each other through Supabase Realtime. The video goes straight from one to the other.

## Set it up once

1. Make a free project at [supabase.com](https://supabase.com/dashboard). Pick a region near you.
2. In the project, open Project Settings → API Keys. Copy the project URL (`https://….supabase.co`) and the **publishable** key. Never use the secret key: everything in the site can be read by its visitors.
3. In Project Settings → Realtime, leave "Allow public access" on. The phone and the computer join a channel whose name is a random 22-letter code.
4. On GitHub, open the repository's Settings → Secrets and variables → Actions → Variables, and add:
   - `SUPABASE_URL`: the project URL
   - `SUPABASE_KEY`: the publishable key
5. Run the `pages` workflow again (Actions → pages → Run workflow).

To use it on your own computer, put the same two values in a file called `.env.local`, which git ignores:

```
VITE_SUPABASE_URL=https://….supabase.co
VITE_SUPABASE_KEY=sb_publishable_…
```

A phone only gives its camera to a page with `https`, so test the phone page on the live site, not on `localhost`.
