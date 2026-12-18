# RaceDiary

A training and race diary for alpine ski racers and their coaches: sessions, snow and weather, videos with drawing tools, side-by-side comparison, technique, mistakes, wellness, races and FIS points, equipment, a map of resorts, goals, coach sharing and an assistant. English and Polish.

It is a static web app (Next.js export). Everything is saved in the browser first (IndexedDB), so it works on a mountain with no signal. When a Supabase project is connected, people can make accounts, and their diary and videos sync between their devices.

Live: https://muniakkuba25.github.io/-fis-entry/diary/ (tile 5 on https://muniakkuba25.github.io/-fis-entry/)

## Run and build

```bash
npm install
npm run dev                                   # http://localhost:3000
BASE_PATH=/-fis-entry/diary npm run build     # static site in out/
```

`BASE_PATH` is the folder the site is served from. Leave it out to serve from the root of a domain.

`npm run build` also copies the video converter (ffmpeg.wasm) into `public/ffmpeg/` and writes the offline service worker and app manifest.

### Deploy on GitHub Pages (how the live site is deployed)

1. Build with the `BASE_PATH` of the folder, as above.
2. Copy everything in `out/` into that folder of the Pages repository (here `diary/` in `muniakkuba25/-fis-entry`).
3. The repository needs an empty `.nojekyll` file at its root, or Pages hides the `_next/` folder.
4. Commit and push. Pages publishes in about a minute.

Any static host works the same way (Netlify, Cloudflare Pages, Vercel, an S3 bucket). It must serve HTTPS: the camera, the location button and the offline mode need it.

## Accounts and cloud sync (Supabase)

Without a project the app works fully on one device, and the Account page says accounts are not switched on yet. To switch them on:

1. **Create a project** at https://supabase.com (the Free plan is enough to start).
2. **Create the database:** open *SQL Editor*, paste all of [`supabase/schema.sql`](supabase/schema.sql) and press *Run*. It creates the tables, the row-level security rules, the private storage buckets and the realtime feed. It is safe to run again after an update.
3. **Addresses:** *Authentication → URL Configuration*
   - Site URL: `https://muniakkuba25.github.io/-fis-entry/diary/`
   - Redirect URLs: `https://muniakkuba25.github.io/-fis-entry/diary/**`
4. **Email sign-up:** *Authentication → Sign In / Providers → Email*: keep *Confirm email* on. The built-in mailer only sends a few emails an hour; for real use, add your own SMTP server under *Authentication → Emails → SMTP settings*.
5. **Google sign-in (optional):** in Google Cloud Console create an OAuth client (type *Web application*) with the redirect URI `https://<project-ref>.supabase.co/auth/v1/callback`, then paste its client ID and secret into *Authentication → Sign In / Providers → Google*.
6. **Apple sign-in (optional):** needs a paid Apple Developer account. Create a Services ID and a Sign in with Apple key, then fill in *Authentication → Sign In / Providers → Apple*.
7. **Two-step sign-in:** authenticator apps (TOTP) are on by default in Supabase. Each user turns it on for their own account on the Account page.
8. **Connect the site:** in *Project Settings → API* copy the **Project URL** and the **anon / publishable** key. Never use the `service_role` / secret key: the app refuses it. Put them in a file `config.json` next to the site's `index.html` (for the live site: `diary/config.json`). See [`supabase/config.example.json`](supabase/config.example.json):

   ```json
   {
     "supabaseUrl": "https://<project-ref>.supabase.co",
     "supabaseAnonKey": "<anon or publishable key>",
     "maxUploadMB": 50,
     "storageGB": 1
   }
   ```

   The anon key is meant to be public: what each user may read and write is enforced by the database rules, not by hiding the key.

   To try a project on one device without changing the site, open *Cloud storage → Advanced: your own cloud project* in the app and paste the same two values there.

### What the schema sets up

- `records`: every diary item of every user, one row each (JSON), with last-writer-wins on `updated_at` and soft deletes, so offline edits from several devices merge.
- `shares`: an athlete invites a coach by email and chooses what the coach sees (training, videos, wellness, equipment, goals) and whether the coach can comment.
- `devices`: the devices signed in to an account, for *log out of all devices*.
- Storage buckets `videos` and `media`, both private. Files are read through signed links that expire after an hour.
- Row-level security on everything: users see only their own rows and files; coaches see only what an athlete shared with them, and write only their own comments and ratings. With two-step sign-in on, nothing is readable until the second step is done.

### Limits to know (Supabase Free plan)

- 50 MB per video file (`maxUploadMB`). iPhone 4K clips are often bigger: the app offers to make a smaller copy before uploading, or raise the limit on a paid plan.
- 1 GB of file storage and 500 MB of database in total.
- Free projects pause after a week with no use; open the dashboard to wake them.
- No automatic backups on the Free plan (the Pro plan has daily backups). Users can export their whole diary as JSON in *Settings*.

## Assistant

The assistant answers questions from the diary itself (counts, mistakes, best runs, coach notes, reports) with no setup.

For open questions, written reports and video observations it can use Claude. Each user pastes their own Anthropic API key in *Assistant → Connect Claude*. The key stays on that device (it is not synced or backed up) and requests go straight from the browser to the Claude API. It uses Claude Opus 5.5 with server-side fallback turned on, so if the model declines a request, another Claude model answers. AI answers are always labelled as AI and kept apart from coach feedback.

## Other external services

- Resort search: the bundled resort list plus OpenStreetMap (Nominatim and Overpass). Map tiles: CARTO basemaps (OpenStreetMap data).
- Weather: Open-Meteo (forecast and archive). Values from it are marked as estimated; the user's own answers are kept separately.
- None of them need a key.

## Not affiliated with FIS

FIS race and points information is only used descriptively. RaceDiary is not affiliated with or endorsed by the International Ski and Snowboard Federation.
