# Journey Into flyhigh-app

*A technical history of FlyHigh — a sports tournament management app built in Expo/React Native + Supabase, spanning April 10–22, 2026.*

---

## 1. Project Genesis

FlyHigh did not begin as a blank canvas in these memory records. When the timeline opens on April 10, 2026 at 10:36 PM, the project is already four weeks old. Observation #1 is titled "FlyHigh App — Project Context & Architecture at Week 4," which means the genesis predates claude-mem entirely. What we observe is the moment the project's persistent memory system came online, during what was called **Semaine 5** ("Week 5" in French — the team uses French for planning language throughout).

The app being built is a **volleyball and pétanque tournament management platform** with a dual-role architecture: Players and Clubs each see a different application, branched at login by whether the authenticated user has a row in the `clubs` table. The founding vision was clear from the first session: a mobile-first app where club administrators could create tournaments, draw up pools, manage match schedules, and enter scores, while players could register their teams, track their pool standings, and follow match results in real time.

The technical stack was already chosen: **Expo 54**, **React Native 0.81.5**, **React 19**, **Supabase** (PostgreSQL + Realtime), **Zustand** for state management, **React Navigation v7**, **lucide-react-native** for icons, **react-hook-form** for forms, and **date-fns** for date utilities. The founding architectural decisions — Zustand stores as the single source of truth, Supabase's Realtime for live updates, a single native stack with tabs inside — were already in place and would prove durable throughout the entire recorded history.

What Week 5 added to this foundation was the feature that made the app actually functional for tournaments: **Matches & Brackets**.

---

## 2. Architectural Evolution

### The Two-Phase Tournament Model

The design work on April 10 (observations #12–#20) established the core data model that would shape everything that followed. The tournament format chosen was a **pool-based two-phase system**: teams are drawn into pools (poules), play a round-robin Phase 1, and then are re-seeded into Phase 2 based on their standings. This is a standard volleyball format, but it required careful database design.

The key decision, recorded in observation #17, was the scoring rules for the pétanque variant of the format. More structurally important was the decision in #13 that **pool standings must auto-refresh on score correction** — this was not a UI nicety but a requirement that forced the architecture toward real-time subscriptions from the start.

Five new database tables were needed beyond the existing schema: `pools`, `pool_teams`, `matches`, `match_teams`, and `standings`. Observation #39 recorded the planned Supabase SQL migration. The type system additions were captured in #45 and #46 — Pool, Standing, and ScoreFormat types added to `src/types/index.ts`.

### The Service Layer

Observation #72 marks the creation of `src/services/matches.ts` — the most important new file of Week 5. The `matchesService` provided nine methods: pool generation, round-robin match generation, score saving, standings computation, phase-2 bracket generation, and several query methods. A critical implementation detail established early and noted in #55: the pool naming function `getPoolName` initially used letters (A, B, C...) and would later be changed to numbers — a seemingly minor decision that generated a dedicated task (#306–#307) in Week 6.

The match generation algorithm (#250) was a simple round-robin without ordering constraints initially. This was quickly identified as producing poor schedules (teams playing back-to-back games), and observation #251–#252 record the addition of `schedulePairs()` and `wouldMake3InARow()` helper functions to enforce a maximum of 2 consecutive matches per team.

### Navigation and Screen Architecture

The navigation layer grew significantly during Week 5. Observation #104 shows the `RootStackParamList` being added and two new screens registered. By the end of the week, four new screens existed: `ScoreEntryModal` (#124), `ClubMatchManagementScreen` (#125), `TournamentMatchesScreen` (#126), and a reworked `JoinTeamScreen` added in Week 6 (#375).

One structural pattern that emerged from the code review pipeline (a two-agent implement+review workflow described in #53) was a recurring import error: `TournamentCard.tsx` imported from `@/types/tournament` which did not exist (#47). This phantom import appears in observations #47, #179, #308, #363, and #376 — it was noted repeatedly but never fully resolved during the recorded period, suggesting it was either a pre-existing issue tolerated in the build or an error in a non-critical path.

### The Worktree Pattern

A notable architectural decision for the *development workflow* itself: observation #32 records the creation of a **git worktree** for `feat/semaine5-matchs`, keeping Week 5 feature work isolated from `main`. This worked correctly but introduced confusion — observation #110 records a "Session Resume" moment where the git state had diverged from memory, with the session on `main` while Week 5 work lived in `.worktrees/feat-semaine5-matchs`. The worktree pattern was used only for Week 5; Week 6 work was committed directly to `main`.

### The Polyfill Crisis

A structural debt that accumulated fast and was paid back within hours was the platform polyfill situation. Observation #154 notes that `url-polyfill` was not installed. Observations #155–#172 chronicle an escalating cascade: installing `react-native-url-polyfill` (#155), adding a `window.location` polyfill for web (#168), hitting a `ReferenceError: document not defined` on Android/Hermes (#169), adding a `document` global polyfill (#170), and finally extracting all of this into a dedicated `src/polyfills.ts` file (#171–#172). The final architecture — polyfills imported as the first line of `App.tsx` — is now recorded in the project's `CLAUDE.md` as a warning to all future developers.

---

## 3. Key Breakthroughs

**The First Working Match Generation (Apr 11, ~12:30 AM).** Observations #72–#76 represent the moment `matchesService` compiled cleanly and passed code review. This was not a dramatic debugging session — it was methodical. The implement+review agent pattern caught three bugs immediately (#82), which were fixed in the same session (#85–#88). The clean TypeScript compile at #88 was the moment Week 5's data layer was genuinely functional.

**Score Entry UX Unlocked (Apr 15, 6:24–6:35 PM).** A full-page reload triggered by every score save (#193–#196) was causing a jarring user experience. The breakthrough at #199 — updating match state in place without reloading — was followed almost immediately by the discovery that the confirmation toast was appearing *before* the updated score rendered (#200). The solution at #204–#207 was an async `onSave` prop with an `ActivityIndicator` spinner that held the modal open until the save completed. This two-step fix within 30 minutes (observations #199 and #207) transformed the score entry flow from frustrating to smooth.

**The Real-Time Subscription Pattern (Apr 17, 4:49–5:13 PM).** The realization that multiple screens needed live data led to the establishment of a durable pattern: Supabase Realtime subscriptions set up inside `useFocusEffect`, with `useCallback`-wrapped load functions that could be called both on focus and from within subscription callbacks. This pattern was applied to `TeamDetailScreen` member lists (#464), `MyTournamentsScreen` registration lists (#469), and match displays (#481–#485). Once the pattern was established, applying it to new screens became mechanical.

**The `captain_id` vs `user_id` Bug (Apr 17, 2:38–2:44 PM).** Observation #444 records a quiet but critical discovery: `TournamentDetailScreen` was querying teams by `user_id` but the actual column was `captain_id`. This single wrong column name meant that team members who were not captains could never see their own tournament matches. The fix at #455–#457 opened the "Voir mes matchs" button to all team members, which was the intended behavior from the start. This was the kind of bug that would have been nearly invisible to a user who was always the captain during testing.

---

## 4. Work Patterns

The project's development rhythm, as revealed by the session breakdown, shows a clear pattern of **evening and night work sessions** with dense bursts of activity:

- **April 10 (108 obs):** Pure design and planning — the entire Week 5 spec written and committed in one evening, ending with the worktree setup.
- **April 11 (65 obs):** Implementation sprint — the service layer, type system, navigation, and screens all built in a single overnight session that ran from midnight to nearly 1 AM.
- **April 15 (58 obs):** Bug fix day — the first real-device testing session exposed six distinct bugs, each addressed in sequence.
- **April 16 (62 obs):** Feature polish — UX improvements to match cards, swipe navigation, button placement, and score colors.
- **April 17 (209 obs):** The largest day by far — Week 6 feature (invite codes + QR) designed, planned, and fully implemented in a single session.
- **April 18 (16 obs):** Documentation day — `CLAUDE.md` written, project structure documented.
- **April 19 (37 obs):** Real-time refinement — pool name display and match subscription bugs fixed.
- **April 22 (11 obs):** Progress review and Week 6 retrospective.

The debugging cycles cluster around first real-device tests. Each time a new feature reached the testing phase (Apr 15 for matches, Apr 17 for invite codes), a burst of bug fixes followed within hours of each other. This is the classic pattern of "it works in my head, now let's see what actually happens on Android."

---

## 5. Technical Debt

### Accumulated Fast, Paid Back Unevenly

The most visible debt accumulation happened during the Week 5 implementation sprint on April 11. Moving quickly to get all screens built, several shortcuts were taken:

1. **Silent error suppression in `allMatchesFinished`** — Supabase query errors were silently caught and returned as `false` instead of thrown. Caught by code review (#82), fixed same session (#85).

2. **Orphaned pool rows on failed inserts** — if `pool_teams` insert failed after `pools` insert succeeded, the pool row was left dangling. Fixed with a best-effort cleanup (#86).

3. **The `@/types/tournament` phantom import** — `TournamentCard.tsx` imported from a module that doesn't exist. This was noted five separate times across sessions but never definitively fixed during the recorded period. It is the clearest example of debt that was acknowledged but deferred.

4. **The `generateMatches` signature** — the function originally extracted `tournamentId` from a Supabase join rather than accepting it as a parameter. This created a hidden dependency. Observation #177 records the refactor to pass `tournamentId` explicitly, triggered by a toast-before-success bug.

5. **The `getMyRegistrations` filter bug** — the function filtered registrations using an ineffective joined-table filter instead of querying the user's teams first. Observation #460–#461 caught and fixed this, but it meant that `MyTournamentsScreen` had been showing incorrect data since the beginning.

6. **Duplicate `Team` and `TeamMember` interface definitions** in `src/types/index.ts` — TypeScript silently merges these, so there was no build error, but the duplication created confusion. Noted in #373 and #374, not resolved in the recorded period.

### Paid Back Promptly

The polyfill situation is the clearest example of rapid debt repayment: the entire cascade from missing polyfill to clean architecture was resolved within a single evening (Apr 11, observations #154–#172). The score entry UX debt (full-page reload) was created in the initial implementation and paid back the first time it was tested (Apr 15). The `silentRefreshPools` refactor (#224) replaced a heavy `loadData()` call to avoid the loading spinner flash — a small but meaningful UX improvement addressed the same day the UX problem was observed.

---

## 6. Challenges and Debugging Sagas

### The Platform Incompatibility Cascade (Apr 11, 11:08 PM – Apr 12, 12:09 AM)

This was the most drawn-out single debugging thread in the recorded history, spanning across a session boundary and multiple different root causes. It began with a simple observation: the logout button did not work on web. The trail then led to:

- **Alert.alert not working on web** (#148) — fixed with a platform-conditional approach
- **Mobile crash: `Cannot read property 'pathname' of undefined`** (#150) — traced to missing URL polyfill
- **URL polyfill installation** (#155), which itself conflicted with the web polyfill approach
- **Web-only `window.location` crash** (#166, #168) — required a separate polyfill
- **Android/Hermes crash: `document is not defined`** (#169, #170) — required yet another polyfill
- **Final consolidation** into `src/polyfills.ts` (#171–#172)

What made this saga particularly painful was that each fix exposed the next problem on a *different platform*. The fix for Android broke web. The fix for web broke the general polyfill approach. The resolution required understanding that React Native on Hermes, Expo Web, and the development server were three fundamentally different runtime environments requiring different polyfill strategies.

### The Real-Time Match Display Saga (Apr 17–19)

Match display in `TeamDetailScreen` was a multi-session problem. The symptoms changed as each layer was fixed:

1. **Apr 17 (6:36 PM, #490–#492):** Matches not appearing at all — traced to incorrect Supabase FK hints in the join query.
2. **Apr 17 (7:08 PM, #493–#496):** Matches appearing empty on first load but populated after refocus — traced to `loadMatches()` being called inside `loadTeamDetails()` before the team details were available.
3. **Apr 19 (11:27–11:29 PM, #519–#524):** Matches not updating in real time when a club created pools — traced to the subscription listening to `UPDATE` events but not `INSERT`.
4. **Apr 19 (11:31–11:45 PM, #525–#545):** Pool name (poule) not displaying after assignment — traced to the pool name being loaded once on mount with no subscription, and then a cleanup issue where the stale `poolSub` channel reference was not being torn down correctly.

Each session resolved one layer and revealed the next. By observation #547, the feature was finally described as "fixed" with the note "real-time pool name and match display fixed in TeamDetailScreen."

### The RLS Policy Maze (Apr 15, 6:12–6:17 PM)

Observations #190–#192 describe a brief but painful encounter with Supabase Row Level Security. Pool and match INSERT operations were silently failing due to RLS policies blocking the club user's writes. Since Supabase RLS failures surface as empty results rather than errors (without explicit `throwOnError()`), the symptom was "nothing happens" rather than an error message. Once the policies were identified and corrected, match display started working (#192).

### The Navigation After Join Bug (Apr 17, 7:10–7:19 PM)

Observation #497–#502 trace a subtle UX problem: after joining a team via invite code, the tournament list didn't refresh. The root cause was that `JoinTeamScreen` called `goBack()` instead of `navigate('MyTournaments')`. The `useFocusEffect` on `MyTournamentsScreen` would only fire if the user navigated *to* that screen, not if it was revealed by popping the stack. The fix — navigating explicitly to `MyTournaments` instead of going back — was three lines of code but required tracing the navigation architecture to understand why the refresh wasn't firing.

---

## 7. Memory and Continuity

The claude-mem system was activated partway through the project (observation #1 is explicitly "Project Context at Week 4"), making it a participant in the project's history rather than a recorder from the start. Several moments in the timeline show the memory system actively shaping development:

**Session Resume Recovery (Apr 11, 10:28 PM).** Observations #109–#116 mark a "Session Resume" after the previous night's incomplete work. Without persistent memory, the session would have had to re-read the entire codebase to understand what was done and what remained. Instead, observations recalled the worktree location (#111), the complete navigation file state (#113), the branch's 7-commit history (#114), and specifically which tasks (1–5) were complete and which (6–9) remained (#116). The session jumped directly to implementation.

**Cross-Session Bug Context (Apr 15, multiple).** The code review findings stored on Apr 11 (#82) were explicitly retrieved on Apr 15 (#83) to inform the fix strategy for Task 4. This is a direct example of saved investigation work: the review had already identified the three problematic patterns; the fix session started from conclusions rather than re-discovering them.

**Architecture Stability.** Because the CLAUDE.md file was created on Apr 18 (#518) using the accumulated memory of all prior sessions, it captures the polyfill requirement, the FK join pattern, the dual-role navigation logic, and other hard-won knowledge as permanent project documentation. Any new developer (or new Claude session) reading CLAUDE.md benefits from the debugging sagas of Apr 11 without having to repeat them.

---

## 8. Token Economics & Memory ROI

The following data was extracted from the claude-mem SQLite database at `~/.claude-mem/claude-mem.db`.

### Raw Metrics

| Metric | Value |
|--------|-------|
| Total observations | 565 |
| Observations for flyhigh-app | 565 |
| Sessions recorded | 8 |
| Date range | Apr 10 – Apr 22, 2026 |
| Total discovery tokens (original work cost) | **1,922,599** |
| Total read tokens (memory storage cost) | ~147,751 |
| Avg discovery tokens per obs (with tokens > 0) | 3,402.8 |
| Avg read tokens per obs (stored text) | 281.4 |
| Compression ratio | **12.1×** |
| Explicit recall events | 2 (confirmed by narrative search) |

### Top 5 Highest-Value Memories

These are the observations representing the most expensive original work — the ones that would cost the most to reproduce from scratch:

| Rank | ID | Title | Discovery Tokens |
|------|----|-------|-----------------|
| 1 | #411 | Navigation prop typed — removed `any` | **80,002** |
| 2 | #25 | Semaine 5 Matchs & Brackets — full implementation plan with all code | 57,382 |
| 3 | #356 | Implementation plan: shareable team invite codes with QR support | 21,235 |
| 4 | #558 | Semaine 6: Shareable Team Invite Codes with QR Support (summary) | 19,264 |
| 5 | #559 | Multiple Realtime Subscription and Navigation Fixes (summary) | 19,264 |

Observation #25 and #356 being near the top makes intuitive sense: they are complete implementation plans — 9-task and 8-task documents respectively — that required reading the full codebase, understanding the existing architecture, designing the feature, and writing all the implementation code before a single line was committed. Observation #411 (typing navigation props) suggests a significant refactoring session occurred on Apr 17 that touched many files.

### Monthly Breakdown

| Month | Observations | Discovery Tokens | Sessions |
|-------|-------------|-----------------|---------|
| 2026-04 | 565 | 1,922,599 | 8 |

*All activity occurred within a single month, so no month-over-month comparison is available yet.*

### Per-Session Breakdown

| Session | Date | Observations | Discovery Tokens | Key Work |
|---------|------|-------------|-----------------|----------|
| 96ab0553 | Apr 10 | 108 | 313,666 | Week 5 design, planning, implementation plan |
| d5bd720b | Apr 11 | 65 | 216,698 | Service layer, screens, navigation, bug fixes |
| ee70883c | Apr 15 | 58 | 178,718 | Real-device testing, 6 bug fix cycles |
| eb20653c | Apr 16 | 62 | 217,137 | UX polish, swipe nav, layout fixes |
| 81a656bc | Apr 17 | 209 | 673,373 | Week 6 full: invite codes, QR, navigation fixes |
| c80e2cfe | Apr 18 | 16 | 77,225 | CLAUDE.md creation, project documentation |
| 62f26ac8 | Apr 19 | 37 | 153,760 | Real-time subscription fixes |
| 1b953286 | Apr 22 | 11 | 94,168 | Week 6 retrospective, memory index |

### ROI Calculation

**Passive recall savings** (context injection at session start):
- Sessions with prior context available: 7 (all except the first)
- Each session receives ~50 observations of injected context
- Avg discovery value of those observations: ~3,400 tokens each
- Conservative relevance factor: 30% (30% of injected context prevents re-work)
- Passive savings estimate: 7 sessions × 50 obs × 3,400 × 0.30 = **357,000 tokens**

**Explicit recall savings** (direct search/retrieval of prior work):
- Confirmed explicit recall events: 2 (obs #83 retrieving #82's code review; session resume #109–#116)
- Each explicit recall prevents approximately 10,000–15,000 tokens of re-investigation
- Explicit savings estimate: 2 × 12,500 = **25,000 tokens**

**Total memory investment** (reading stored observations):
- Total read tokens consumed: ~147,751

**ROI calculation:**

| Category | Tokens |
|----------|--------|
| Passive recall savings | 357,000 |
| Explicit recall savings | 25,000 |
| **Total savings** | **382,000** |
| Memory investment (read cost) | 147,751 |
| **Net benefit** | **234,249** |
| **ROI ratio** | **2.58×** |

This is a conservative estimate. The actual savings are likely higher because the Apr 11 session resume (#109–#116) alone probably saved 30–60 minutes of codebase re-exploration, and the CLAUDE.md creation session (#503–#518) was entirely possible only because eight sessions of observations were available to synthesize.

---

## 9. Timeline Statistics

### Date Range and Volume

| Statistic | Value |
|-----------|-------|
| First observation | Apr 10, 2026, 10:36 PM |
| Last observation | Apr 22, 2026, 2:30 PM |
| Total span | 12 days |
| Total observations | 565 |
| Active development sessions | 8 |

### Observation Type Breakdown

| Type | Count | Percentage |
|------|-------|-----------|
| Discovery (🔵) | 276 | 48.8% |
| Bug fix (🔴) | 118 | 20.9% |
| Feature (🟣) | 94 | 16.6% |
| Change (✅) | 55 | 9.7% |
| Decision (⚖️) | 14 | 2.5% |
| Refactor (🔄) | 8 | 1.4% |

The discovery-to-fix ratio (48.8% discoveries, 20.9% bug fixes) reflects a development style that invests heavily in understanding before acting. For every bug fix, there are roughly 2.3 discovery observations — the investigation phase is thorough and well-documented.

### Most Active Days

| Day | Observations | Primary Focus |
|-----|-------------|--------------|
| Apr 17 | 209 | Week 6 full implementation (invite codes + QR) |
| Apr 10 | 108 | Week 5 design and planning |
| Apr 11 | 65 | Week 5 implementation sprint |
| Apr 16 | 62 | UX polish and layout fixes |
| Apr 15 | 58 | Real-device bug fixing |

### Session Duration Indicators

The longest single debugging effort by observation density was April 17, with 209 observations in one session — an extraordinary output that covered feature design, eight implementation tasks with sub-agent review cycles, multiple bug fixes, and real-time subscription work. The platform compatibility debugging saga of April 11–12 (observations #140–#172) spanned a session boundary and involved the most distinct root causes of any single bug thread.

---

## 10. Lessons and Meta-Observations

### What a New Developer Would Learn

**The FK join pattern is non-negotiable.** The database has multiple foreign keys between the same tables (particularly around `match_teams` and `matches`). Every Supabase `select()` that traverses these relationships must specify the relation name explicitly, or the query returns an ambiguity error. This bitten the project twice (observations #82, #491) before it was codified in CLAUDE.md.

**Platform assumptions are always wrong.** Every feature that touched authentication, URL handling, or DOM APIs eventually required a platform-specific fix. `Alert.alert` doesn't work on web. `URL` and `URLSearchParams` don't exist in Hermes. `document` doesn't exist in React Native. The polyfill file (`src/polyfills.ts`) exists precisely because these assumptions were wrong in production.

**RLS failures look like empty results.** When a Supabase operation is blocked by Row Level Security, there is no error — the query simply returns no rows. This makes RLS bugs look like data bugs, and at least one debugging session (observations #190–#192) was spent investigating the data before the policies were checked.

**The `useFocusEffect` + Supabase Realtime combination is the right pattern for live screens.** After multiple iterations across `TeamDetailScreen`, `MyTournamentsScreen`, and others, the winning pattern emerged: use `useFocusEffect` to subscribe and load on screen focus, unsubscribe on blur, and use `useCallback` for load functions so they can be called from both the focus handler and realtime callbacks without stale closures.

**Navigation action after mutation matters.** `goBack()` vs `navigate('ScreenName')` are not interchangeable when the destination screen has `useFocusEffect` data loading. `goBack()` reveals an already-mounted screen without triggering focus; `navigate()` triggers focus and therefore the data refresh. This distinction caused observation #498–#502.

### Recurring Themes

**Rapid feature work, rapid debt.** The pace of development — entire features built in single overnight sessions — produced working code quickly but consistently generated several categories of debt: wrong column names, missing sort clauses, ineffective filters. The debt was generally caught within one or two sessions through code review and real-device testing.

**French-language planning, English-language code.** The planning documents, session summaries, and many observation titles are in French. The code itself is English. This bilingual workflow is consistent throughout and causes no apparent friction, though it does mean the CLAUDE.md (in English) and the design specs (in French) exist in different registers.

**The sub-agent review pattern adds real value.** The two-agent implement+review workflow (described in #53 and used throughout Week 5) caught real bugs — the three issues in #82 were found by the review agent, not the implementation agent. The overhead of running a second agent is justified by the catch rate.

**Memory compounds over time.** The most tangible benefit of the claude-mem system in this project is not any single recall event but the CLAUDE.md file created on April 18. That file encodes the polyfill requirement, the FK join pattern, the dual-role architecture, the service file structure, and the UI conventions — all derived from eight sessions of accumulated observations. It is a persistent artifact that will benefit every future session, whether or not claude-mem is actively injecting context. The memory system effectively wrote its own successor.

### The Project's Trajectory

FlyHigh entered its recorded history as a functional but feature-incomplete tournament app. In twelve days, it gained: a complete two-phase match management system with pool generation, score entry, standings, and phase-2 brackets; a shareable team invite code system with QR generation and clipboard sharing; a real-time subscription architecture applied across four screens; a `useFocusEffect`-based navigation refresh pattern; and a comprehensive CLAUDE.md that encodes the project's hard-won knowledge for future sessions.

The recorded history ends on April 22 with the memory index created (#554–#555) and Week 6 fully validated. The next milestone — "Étape 2 (profil utilisateur)" — was planned for April 21 but had not yet begun. The project is young, the architecture is sound, and the most expensive bugs are now memory.

---

*Report generated April 22, 2026. Analyzed 565 observations across 8 sessions spanning April 10–22, 2026. Total original work represented: 1,922,599 discovery tokens. Memory read investment: ~147,751 tokens. Compression ratio: 12.1×.*
