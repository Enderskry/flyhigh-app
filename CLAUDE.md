# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm install          # Install dependencies
npm start            # expo start --tunnel (default dev server)
npm run start:lan    # Start with LAN host (IP 192.168.1.18)
npm run android      # Start and target Android
npm run ios          # Start and target iOS
npm run web          # Start and target Web
```

```bash
npm run typecheck    # TypeScript check (Edge Functions excluded, they run on Deno)
npm test             # Unit tests in tests/ (node:test, in-memory fake Supabase; SQL functions run on PGlite)
bash tests/android/run.sh <apk> <dossier>  # Android emulator scenario (Maestro + fake Supabase); CI: .github/workflows/android.yml
```

CI (`.github/workflows/ci.yml`) runs both on every push and bundles the app for Android and Web.

## Path Aliases

`@/*` maps to `./src/*` (configured in both tsconfig.json and babel.config.js).

## Architecture

**FlyHigh** is a sports tournament management app with two distinct user roles: **Players** and **Clubs**. This distinction drives the entire navigation and feature split.

### Dual-role navigation (`src/navigation/index.tsx`)

On login, the app checks whether the authenticated user has a record in the `clubs` table. If yes → Club tab layout (3 tabs: ClubHome, CreateTournament, Profile). If no → Player tab layout (4 tabs: Home, MyTournaments, JoinTeam, Profile). Modal stack screens (TournamentDetail, TeamDetail, ClubMatchManagement, etc.) are layered on top of the tabs in a single native stack.

### State management (`src/stores/`)

Three Zustand stores:
- **authStore** — session, user, profile (populated on auth state change in `App.tsx`)
- **teamsStore** — local team list and selected team; mutations go through the store
- **tournamentsStore** — async fetch/search from Supabase; filters live here

Stores are the single source of truth. Screens call store actions rather than hitting services directly (except for one-off mutations where stores aren't involved).

### Backend (`src/services/`)

All backend calls go through Supabase (`src/services/supabase.ts`). The client is initialized with `AsyncStorage` for session persistence and auto-refresh. Every request has a timeout (`fetchWithTimeout.ts`): one lost answer would otherwise freeze the whole app, since the client queues requests behind the session. Use `getCurrentUser()` rather than `auth.getUser()`. On Android, `plugins/withConnectionCheck.js` drops dead connections. Credentials come from `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` in `.env`.

Service files by domain:
- `auth.ts` — sign up (creates profile + optional club row), sign in, profile fetch
- `teams.ts` / `tournaments.ts` / `matches.ts` — domain CRUD and queries
- `scoring.ts` / `bracket.ts` / `schedule.ts` / `referee.ts` — pure functions (set rules, bracket seeding, final ranking, court schedule and refereeing duties, point counting), no Supabase access

Several screens use **Supabase Realtime** subscriptions for live updates (matches, team members). These are set up inside `useFocusEffect` so subscriptions are torn down when the screen loses focus.

### Key DB tables

`profiles`, `clubs`, `tournaments`, `teams`, `team_members`, `registrations`, `pools`, `pool_teams`, `matches`, `match_teams`, `notifications`, `team_invites`, `player_searches`, `team_openings`, `join_requests`, `push_tokens`

Team stats, `current_teams` and the team limit are maintained by DB triggers (`supabase/migrations/`), not by the app. Invite codes live in `team_invites` and go through the `generate_invite_code` / `join_team_by_code` RPCs.

Scores and the final bracket go through the `save_match_score` / `launch_bracket` / `cancel_bracket` RPCs, never direct writes: `save_match_score` also moves the winner to the next round. The court schedule goes through `save_schedule` / `shift_schedule`. The refereeing team uses `referee_live_score` / `referee_save_score` (only for its own match, only until the match has a score); `start_refereeing` reserves the match for one player, `release_refereeing` frees it.

Team search is always tied to a tournament (`teamSearch.ts`). Writes go through RPCs (`look_for_team`, `look_for_players`, `ask_to_join`, `invite_player`, `answer_join_request`, `group_players` for the club, `leave_team`); only withdrawals are direct deletes. Profiles stay private: only the first name is copied into these tables.

Levels: one seven-step scale (Bronze to Élite, with federation landmarks) for players, teams and listings (`src/utils/levels.ts`, same order as `level_rank()` in the DB). Players have one level per format in `profiles.format_levels`; `skill_level` is the legacy fallback.

Notifications are created only by the DB (`notify_*` functions), never by the app: `notifications` has no insert policy. Every inserted row is also pushed to the phones in `push_tokens` through Expo (`send_push` trigger, pg_net). `remind_matches` runs every minute (pg_cron) and warns players and referees 15 minutes before a match. Clubs are notified of registrations, withdrawals and scores sent by referees (`notify_club`), never of their own actions. A captain can withdraw the team only until pools or matches exist (`check_withdrawal` trigger). The app only registers its token (`src/services/push.ts`, no-op on web).

Matches queries require explicit FK joins because there are multiple foreign keys between tables — always specify the relation name in Supabase `select()` calls to avoid ambiguity errors.

### Polyfills

`src/polyfills.ts` must be imported first in `App.tsx` (before Supabase) to patch `URL`, `URLSearchParams`, and other globals missing from the Hermes JS engine.

### UI conventions

- Icons: `lucide-react-native`
- Toasts: `react-native-toast-message` (configured in `App.tsx` with custom success/error/info renderers)
- Forms: `react-hook-form`
- Date utilities: `date-fns`
- Colors and screen name constants: `src/utils/constants.ts`
