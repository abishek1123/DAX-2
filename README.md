# DAX-2

dax is an "OS for college clubs": one place for a club's or community's tasks, chat, calls, documents, events and posts. Pilot at VIT Vellore.

This branch is a working front-end prototype. It uses one glassmorphism design with a light mode (beige #F4EBE2 with brown #431F0E) and a night mode (navy #0A182F with charcoal #1F1F1F panes). Buttons lift and glow on hover, the cursor is a white glowing arrow with a glitter trail, and dropdowns are custom glass menus.

## Run it

```bash
npm install
npm run dev          # http://localhost:5173
npm run build        # normal build in dist/
npm run build:single # one self-contained HTML file in dist-single/
```

Demo accounts:

- **aarav / demo1234**: head of VIT Robotics Club, so every permission is on.
- **dax_team / admin1234**: the dax team. Sees the verification queue and approves or rejects clubs.

Or register a new account.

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

- Data lives in the browser (localStorage) as sample data. Supabase replaces `src/core/store.ts` later; its actions map onto tables and RLS rules.
- Passwords are hashed in the browser only for the mock. Real auth comes from Supabase.
- Calls are UI only. Files (documents and task submissions) are capped at 700 KB each while they live in the browser.

## Code map

- `src/core/`: types, sample data (`seed.ts`), the store with every action and permission check (`store.ts`), roles (`perms.ts`), theme prefs (`prefs.ts`).
- `src/auth/`: sign in, register, interests step, and the Saturn backdrop (`Backdrop.tsx`).
- `src/app/`: the app shell and sidebar (`Shells.tsx`) and shared pieces (`common.tsx`).
- `src/pages/`: every screen. `MyTasks.tsx` is the task wheel; `Review.tsx` is the dax team's verification queue.
- `src/styles.css`: light and night colours as CSS variables, plus the glass components.

Stack: React 19 + TypeScript + Vite, Zustand (with Immer), lucide-react icons.
