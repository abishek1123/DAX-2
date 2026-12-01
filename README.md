# DAX-2

dax is an "OS for college clubs": one place for a club's or community's tasks, chat, calls, documents, events and posts. Pilot at VIT Vellore.

This branch is a working front-end prototype with two designs to compare, both glassmorphism, each with a light and a night mode:

- **Design A**: slim icon rail, top bar with section tabs, 2×2 card grid. Light is cream and brown; night is espresso and peach.
- **Design B**: full labelled sidebar, top bar, 3-up card grid. Light is pale blue and deep green; night is navy and mint.

Switch with the floating **Design A/B · Light/Night** control in the bottom-right corner. Both designs share the same data, so you can flip between them on the same screen.

## Run it

```bash
npm install
npm run dev          # http://localhost:5173
npm run build        # normal build in dist/
npm run build:single # one self-contained HTML file in dist-single/
```

Demo account: **aarav / demo1234** (head of VIT Robotics Club, so every permission is on). Or register a new account.

## What works

- Opening page: wallpaper on one half; username/mail, password and "Register as a new user" on the other.
- Register: name, what should we call you (nickname), mail, password.
- Onboarding: what you like, languages, interests; then age, sex, college, year; then communities to join (or start your own).
- Home: your tasks, upcoming events, communities, suggestions, and a scrolling feed of posts from your communities that ends with "You're all caught up".
- Community: About page with the rotating ring of floating function cards, Assigned tasks (drag-and-drop board, checklists, comments), Chat channels (reactions, heads-only announcements channel), Posts (polls, pinning, announcements), Calls (voice room UI), Documents (notes, links, file upload, folders), Events (RSVP), Members (join requests, roles, remove), Functions (roles and permission matrix, channels, invite code, settings).
- Roles and permissions: Head, Core team, Member, plus custom roles. Permissions cover assigning and managing tasks, approving and removing members, managing roles, announcements, pinning, channels, documents, events, calls and editing the community. The head role always keeps every permission.
- Privacy: everyone appears by their member name in each community. Real names show only to heads, and to friends if the person allows it (Profile, "Who can see your real name").
- Friends: requests, add by nickname, direct messages.
- Search, notifications, invite codes, clubs (heads approve joins) and hangouts (open, Discord-style).

## Not real yet

- Data lives in the browser (localStorage) as sample data. Supabase replaces `src/core/store.ts` later; its actions map onto tables and RLS rules.
- Passwords are hashed in the browser only for the mock. Real auth comes from Supabase.
- Calls are UI only (no audio or video). Files are capped at 700 KB each while they live in the browser.

## Code map

- `src/core/`: types, sample data (`seed.ts`), the store with every action and permission check (`store.ts`), roles (`perms.ts`), theme prefs (`prefs.ts`).
- `src/auth/`: opening page, register, onboarding, hero wallpapers.
- `src/app/`: the two shells (`Shells.tsx`) and shared top-bar pieces (`common.tsx`).
- `src/pages/`: every screen.
- `src/styles.css`: the four colour themes as CSS variables, plus the glass components.

Stack: React 19 + TypeScript + Vite, Zustand (with Immer), lucide-react icons. shadcn/ui and TanStack Router can come in when we wire the backend.
