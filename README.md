# DAX-2

dax is an "OS for college clubs": one place for a club's or community's tasks, chat, calls, documents, events and posts. Pilot at VIT Vellore.

This branch is a working front-end prototype. It uses one glassmorphism design with a light mode (beige #F4EBE2 with brown #431F0E) and a night mode (navy #0A182F with charcoal #1F1F1F panes). Buttons lift and glow on hover, the cursor is a white glowing arrow with a glitter trail, and dropdowns are custom glass menus.

## Run it

```bash
npm install
npm run dev          # offline demo with sample data (no .env.local)
npm run build        # production build in dist/ (uses .env.production, so it talks to Supabase)
npm run build:single # one self-contained HTML file in dist-single/ (always the offline demo)
```

Offline demo accounts: **aarav / demo1234** (club head) and **dax_team / admin1234** (dax team).

## Backend (Supabase)

Everything lives in `supabase/migrations/` and is applied in order:

| File | What it holds |
| --- | --- |
| `…0100_schema.sql` | Tables, constraints and indexes for every access path |
| `…0200_rls.sql` | Explicit grants (auto-grant is off) and row-level security on every table |
| `…0300_api.sql` | Server rules: join flow, invites, roles, task review and points, mentions, rate limits, read receipts, check-in, data export and account deletion |
| `…0400_storage_realtime.sql` | File buckets (private club files, public club pictures) and realtime broadcast on private topics |

The browser only ever holds the **publishable** key. Every permission is enforced in Postgres, so a modified client can't skip approval, see another club's chat or give itself points.

Scaling choices that keep it on the free tier for a long time: per-row realtime goes through `realtime.broadcast_changes` on one topic per club and one per user (not Postgres Changes); counts (members, likes, comments, RSVPs, reads, points) are kept by triggers instead of counted on read; chat and posts page with keyset pagination; unread counts come from one RPC capped at 100; images are shrunk in the browser before upload.

### Local backend and tests

```bash
npm run db:start     # needs Docker; starts Postgres, Auth, Storage and Realtime
npm run db:reset     # re-applies every migration
npm run test:db      # 22 API tests that sign in as real users and try to break the rules
cp .env.example .env.local  # then paste the local publishable key from `npx supabase status`
```

### Hosting

`vercel.json` serves the app as a single-page app (so links like `/c/<club>/tasks` work on refresh) with long caching for built assets. In Supabase, set **Authentication → URL configuration → Site URL** to the deployed address and add it to the redirect list.

## What works

- **Sign in and register**: full-screen Saturn with linked community nodes orbiting it (slow motion, slight pointer parallax), glass card in the centre. Sign in with username or any email.
- **Sign-up**: name, nickname, email, password, then one step for what you like (the list grows as communities add topics), languages and a bio. Then straight into the app.
- **Home**: a welcome guide for new people (profile, join clubs, task wheel, start a club), your points and level, tasks, events, communities, suggestions and a feed.
- **My tasks**: a 3D task wheel. Swipe or drag sideways, scroll, or use the arrow keys. Only sideways swipes turn it. It has momentum, snaps to a card and ticks (sound plus vibration where the device supports it) as each card passes. Clicking a card opens the task, and "Random task" spins to a task, favouring the nearest deadlines. Points and level sit beside it.
- **Task submissions and points**: each task has reward points (set by people who can assign tasks). Assignees hand in work with a note and files. A reviewer (the task's creator or anyone who can manage tasks) approves it, which marks the task done and gives every assignee the points, or asks for changes. Each community shows its top contributors.
- **Verified clubs**: anyone can start a club or hangout. A head can ask for verification by naming the institution and the club's official name. The dax team reviews the request in the verification queue. Verified clubs get a blue tick and "Verified · institution" wherever they appear, and Discover can filter to them.
- **Domains**: a community can have domains (for example ML, AI, Development and Finance). They sit under the community in the left sidebar. Picking one filters tasks, chat channels and documents to that domain, and people can join or leave domains. Heads manage domains in Functions.
- **Community pages**: About (rotating ring of function cards, heads, events, leaderboard, domains), Assigned tasks (drag-and-drop board), Chat, Posts, Calls (UI only), Documents, Events, Members, Functions (roles, permissions, channels, domains, verification, invite code).
- **Roles and permissions**: Head, Core team, Member, plus custom roles. The head role always keeps every permission.
- **Privacy**: everyone appears by their member name in each community. Real names show only to heads, and to friends if the person allows it.
- **Friends**, search, notifications, invite codes, clubs (heads approve joins) and hangouts (open, Discord-style).

## Not real yet

- Calls are hidden until Phase 2.
- The offline demo keeps data in the browser and caps files at 700 KB. With the backend, files go to Supabase Storage (10 MB each).

## Code map

- `src/core/`: types, sample data (`seed.ts`), the store with every action and permission check (`store.ts`), roles (`perms.ts`), theme prefs (`prefs.ts`).
- `src/core/backend.ts`, `sync.ts`, `router.ts`: the Supabase client, loading/realtime/writes that keep the store in step with the server, and URL routing.
- `src/auth/`: sign in, register, interests step, and the Saturn backdrop (`Backdrop.tsx`).
- `src/app/`: the app shell and sidebar (`Shells.tsx`) and shared pieces (`common.tsx`).
- `src/pages/`: every screen. `MyTasks.tsx` is the task wheel; `Review.tsx` is the dax team's verification queue.
- `src/styles.css`: light and night colours as CSS variables, plus the glass components.

Stack: React 19 + TypeScript + Vite, Zustand (with Immer), lucide-react icons, Supabase (Postgres, Auth, Storage, Realtime).
