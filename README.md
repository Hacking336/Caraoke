# Caraoke

for fun and jamming with no internet

A full-stack karaoke management and singing system. One app, one database, two dashboards:

- **Admin console** (`/admin`) — dashboard overview, revenue charts, now playing, song queue, song library, reservations, rooms, customers, reports, inventory, settings and users.
- **Customer studio** (`/dashboard`) — karaoke player with synchronized lyrics, search, queue, favorites, playlists, history, room info, song requests and room chat.

## Tech stack

- Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4
- SQLite through Node's built-in `node:sqlite` (`data/caraoke.db`, created and seeded on first run)
- Custom session auth with scrypt password hashing and role-based access control on every API route

## Run locally

Requires Node.js 24 or newer.

```bash
npm install
npm run dev        # http://localhost:3000
```

Other scripts: `npm run build`, `npm start`, `npm run typecheck`, `npm run generate:audio`.

## Demo accounts (sample data)

| Role     | Email               | Password       |
| -------- | ------------------- | -------------- |
| Admin    | `admin@caraoke.ph`  | `Admin123!`    |
| Customer | `maria@caraoke.ph`  | `Customer123!` |

Other seeded customers: `juan@caraoke.ph`, `ana@caraoke.ph`, `mark@caraoke.ph` (same customer password). `bea@caraoke.ph` is inactive. The database is seeded with 12 rooms, 30 songs, customers, reservations, payments, queues and play history.

## Songs, audio and lyrics

- The playable tracks in `public/audio/` are original instrumental recordings synthesized by `scripts/generate-audio.mjs`, with original timed lyrics. They are demo content, marked "Original demo track" / "Sample data" in the UI.
- Real song entries are metadata only ("No licensed audio"). The player shows a clear message instead of pretending to play.
- Admin > Settings has a provider configuration section for a licensed music/lyrics provider. It stores the provider name, URL and API key and reports status as configured, not connected. No provider sync runs.

## Deploy on Render (from GitHub)

The repository includes `render.yaml` (Node runtime, free plan, `npm run build` + `npm start`, health check `/login`).

1. Open the Render dashboard, choose **New + > Blueprint**, and select the `Hacking336/Caraoke` repository.
2. Confirm the `caraoke` service and click **Apply**. Render builds and deploys `main` automatically on each push.

Notes:

- `npm start` uses `scripts/start.mjs`, which listens on `$PORT` (Render sets it) and `0.0.0.0`.
- The free plan has no persistent disk. The SQLite file lives on the instance and is reseeded with demo data after each deploy or restart. To keep data, use a paid instance and add a disk mounted at `/opt/render/project/src/data`.
- Sessions use a `Secure` cookie when `NODE_ENV=production`. Set `COOKIE_SECURE=false` only for plain-HTTP local production testing.
- Change the demo admin password after the first login on a public URL.

## Project layout

- `src/app/admin/*` — admin pages, `src/app/dashboard/*` — customer pages, `src/app/api/*` — API routes
- `src/components/*` — shared UI, including `KaraokePlayer.tsx` (audio, timed lyrics, mic and effects)
- `src/lib/*` — database, seed, auth, queue, player, reports and helpers
- `scripts/generate-audio.mjs`, `scripts/start.mjs`
