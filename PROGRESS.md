# AeroGuide Project Progress

| Chunk or task | Work | Status |
| --- | --- | --- |
| 1.1 | Install and verify development tools | Completed |
| 1.2 | Create GitHub repository and add project files | Deferred |
| 1.3 | Initialize React, Vite and Tailwind CSS frontend | Completed |
| 1.4 | Initialize FastAPI backend and health endpoint | Completed |
| 1.5 | Connect frontend and backend, verify and commit | Completed |
| 2 | SQLite database, SQLAlchemy models and sample airport data | Completed. Mumbai demonstration dataset, read-only API, and mandatory reachability and security tests passed. |
| 3 | Dijkstra routing engine and tests | Completed locally. Phase C verification passed. |
| 4 | Airport selection, interactive indoor maps and step-by-step directions | Milestones 4.1–4.7 passed final verification. Local completion takes effect with the Phase C checkpoint. |
| 5 | Nearest facility finder | Milestones 5.1–5.6 and the refined interface passed final verification. Local completion takes effect with the Phase C checkpoint. |
| 6 | Airport procedures, emergency contacts, support and feedback | Pending |
| 7 | Ticket and boarding pass scanner | Pending |
| 8 | Flight dashboard, flight status, gate navigation and reminders | Pending |
| 9 | Airport chatbot with navigation integration | Pending |
| 10 | PWA, final testing and deployment | Pending |

## Chunk 1 work log

### 12 December 2026 — initial setup

| Status | Work and verification |
| --- | --- |
| Completed | Established project requirements, scope and technology choices at the planning level. |
| Completed | Created the project under the selected workspace. Verified Python 3.13.3, system pip 26.2.1, Git 2.53.0.windows.2, Node.js 26.15.0 and npm 11.21.3. Node and npm ran from `C:\Program Files\nodejs`. |
| Completed | Created `backend/.venv` with pip 25.0.1 and initialized local Git on `main`. Created the required documentation and dependency manifests. Verified Git ignores generated files, local caches and the SQLite database. |
| Completed | Parsed the backend Python source, checked the Vite configuration syntax with Node, validated the frontend package manifest, and ran `SELECT 1` using Python's built-in SQLite 3.49.1 in memory. |
| In progress | Added React landing page, Tailwind configuration, FastAPI health route, CORS settings and SQLAlchemy connection code. These need runtime verification. |
| Blocked | npm could not resolve `registry.npmjs.org` (ENOTFOUND). pip reported DNS error 11001 on its initial attempt and could not resolve the pinned FastAPI package on retry. Both package registry hostnames failed a direct DNS check. Neither cache contained the required packages. Backend startup reported a missing Uvicorn module. Frontend startup and build reported a missing Vite executable. The project packages and frontend lockfile are pending a successful install. |
| Pending after install | Run both servers, check the API response and CORS, confirm React rendering and applied Tailwind styles in a browser, exercise the file-backed SQLAlchemy query, build for production and check resolved dependency compatibility with `pip check` and `npm ls`. |

### 12 December 2026 — initialization resumed

The requested scope was initialization tasks 1.3–1.5. The initial log called initialization Chunk 4 under an interim 20-chunk roadmap. The approved 10-chunk roadmap is restored above.

| Status | Work and verification |
| --- | --- |
| Passed | Recreated only `backend/.venv` because the relocated `pip.exe` launcher exited with code 1 and its original Python path no longer existed. The new launcher reports pip 25.0.1 under the current project path. |
| Passed | The user verified DNS for PyPI and npm and found Node.js and npm in Windows CMD. The sandbox still reported `The remote name could not be resolved` and npm `getaddrinfo ENOTFOUND registry.npmjs.org`. With network approval, both registries resolved the existing pins and installation succeeded. `pip check` and `npm ls` exited successfully. npm generated `frontend/package-lock.json`. |
| Passed | Verified FastAPI 0.168.0, Uvicorn 0.56.0 and SQLAlchemy 2.0.59 on Python 3.13.3. Verified React and React DOM 19.3.1, Vite 8.4.2, `@vitejs/plugin-react` 6.3.1, and Tailwind CSS and `@tailwindcss/vite` 4.3.5 on Node.js 26.15.0. |
| Passed | FastAPI and Vite started on loopback ports 8000 and 5173. The frontend URL returned HTTP 200. `GET /api/health` returned HTTP 200 with `{"status":"ok","database":"connected"}`. SQLAlchemy opened `backend/aeroguide.sqlite3` using SQLite 3.49.1 and `SELECT 1` returned `1`. |
| Passed | FastAPI returned the matching `Access-Control-Allow-Origin` header for `http://127.0.0.1:5173` and `http://localhost:5173`. It omitted the header for `http://127.0.0.1:5174`. |
| Passed | `npm run build` generated `frontend/dist/index.html`, JavaScript and CSS. The compiled CSS contains Tailwind utilities for full-height layout, centering, heading size and background color. |
| Resolved | The in-app browser initially returned `net::ERR_CONNECTION_TIMED_OUT`, and the user stopped the automated Chrome retry. The manual browser check below completed verification. |

### 12 December 2026 — manual verification and closeout

| Status | Work and verification |
| --- | --- |
| Passed | The user manually opened `http://127.0.0.1:5173/` and confirmed the **AeroGuide** heading, applied Tailwind styling and **API connected** status. This verified that React rendered the page and the browser reached FastAPI. |
| Completed | Reviewed the staged files and verified Git ignores virtual environments, installed packages, caches, build output, secret files and the SQLite database. The first local commit, `3d93194bb9ab592404b6c9a355ee6b1ccee65703` (Initialize AeroGuide project foundation), succeeded on `main`. |
| Deferred | Task 1.2 remains open for GitHub repository creation and adding the project files there. |

### Chunk 1 planning estimate and cost

- **Initial overall effort estimate was 10%.** The foundation passed dependency, runtime, browser and build verification. GitHub setup was deferred.
- **Additional expenditure is ₹0.** No paid dependencies or services were used.

## Chunk 2 work log

### Phase A — approved design

Phase A completed the database design and planning. Implementation began in Phase B. The exact Phase A completion date is unconfirmed.

### 13 December 2026 — previously reported Phase B implementation and verification

| Status | Work and verification |
| --- | --- |
| Completed | Added ten SQLAlchemy models, per-connection SQLite foreign key enforcement, and composite keys that reject cross-airport graph connections. Added six read-only resources for airports, terminals, floors, navigation nodes, navigation edges, and facilities. The fictional test airport used the same schema, loader and API with two terminals and three floors, including one-way elevator, escalator, and stair fixture edges. |
| Completed | Bundled the original BOM Terminal 2 Level 4 academic schematic data. The airport identity is source-checked. Map geometry, facility locations, connections, and travel times are illustrative. The bundle contains 1 airport, 1 terminal, 1 floor, 51 nodes, 99 directed edges, 28 categories, and 41 facilities, including 2 entrances, 2 security checkpoints, and 6 boarding gates. |
| Passed | Tested initial startup, repeated seeding, partial seed repair, rollback on conflicting or invalid data, and preservation of compatible local changes and feedback. After deleting an isolated SQLite test file, startup restored the original bundled IDs. The earlier feedback and database-only edits were absent from the replacement file. |
| Passed | All 26 automated tests passed. Live Uvicorn returned the original health response and the seeded airport catalog. CORS allowed the existing frontend. Headless Chrome rendered **AeroGuide** and **API connected**. The Vite production build passed. |
| Passed | Each entrance reached all 41 facilities in the eligible screened-passenger scenario and all 20 landside facilities in the landside scenario. The other 21 facilities are intentionally unavailable to landside passengers because they are in the screened zone. There were no unexpected disconnected passenger nodes. |
| Passed | All 12 eligible entrance-to-gate combinations passed, with 0 failures. All 12 became unreachable when checkpoint transitions were removed. Ineligible and unscreened scenarios reached no screened gates, including when a test passenger held a boarding pass. One-way connections were respected, and restricted fixture nodes and edges were separated from passenger routes and omitted from the public API. |

**Remaining limitations.** The graph tests cover the academic schematic. The single-level demonstration shows three vertical transport landings and has no inter-floor routes. No reliable geographic calibration or verified walking distances are bundled. Insert-only seeding preserves existing rows and requires a separate update to change them. Local SQLite storage on free Render is temporary.

**Reported cost and status.** Additional expenditure was ₹0, with no blocking failures reported. Task 1.2 remained deferred and Chunk 3 was pending approval.

### 13 December 2026 — final local verification

| Check | Newly verified result |
| --- | --- |
| Documentation and dataset | README and architecture now explicitly describe the single-floor Level 4 scope, landing points without inter-floor connections, illustrative map and estimates, indoor GPS limitation, multi-airport bundles, and SQLite recovery limits. The BOM JSON was reformatted with two-space indentation. Parsed values and key and array order matched before and after. All dataset counts and the illustrative label were confirmed unchanged. |
| Automated tests | 26 passed, 0 failed, 0 skipped. The suite covered all six read-only resources, the existing health response, repeated seeding, record preservation, transaction rollback, restoration after SQLite file loss, and multi-airport isolation including rejection of cross-airport edges. |
| Graph and security | All 12 eligible entrance-to-gate combinations passed. With checkpoint transitions removed, neither entrance could reach a boarding gate. Restricted-area, one-way, and facility reachability checks passed. Each entrance reached 41 facilities in the eligible screened scenario and 20 in the landside scenario. |
| Build and smoke test | Vite production build passed. On localhost, the existing API health response, CORS, and seeded BOM catalog passed. Headless Chrome rendered **AeroGuide** and **API connected** using a temporary database and browser profile. The project database checksum and modification timestamp were unchanged. |

**Final local status.** Chunk 2 passed its acceptance checks. No blocking failures remain. Task 1.2 is deferred, and Chunk 3 has not started. Additional expenditure for closeout was ₹0.

### Roadmap and effort estimate

- **Completed roadmap tasks.** Chunk 1 tasks 1.1, 1.3, 1.4 and 1.5 are complete. Task 1.2 remains deferred. Chunk 2 Phase A design and Phase B implementation are complete.
- **Completed locally at Chunk 2 closeout.** The Chunk 1 local foundation and Chunk 2 database work were complete. Chunks 3–10 were pending at that point.
- **Estimated overall effort completed is about 15%.** This planning judgment keeps the initial 10% estimate for the local foundation and adds roughly 5 percentage points for the database, demonstration dataset, read-only API, and tests. Routing, maps, passenger workflows, integration, and deployment still account for most of the expected work. The estimate is separate from roadmap counts.

## Chunk 3 work log

### Phase A — approved routing design

Phase A covered design only. The design was approved with refinements before implementation. Its exact completion date is unconfirmed.

### 13 December 2026 — Phase B implementation and local verification

| Check | Result |
| --- | --- |
| Routing and API | Implemented airport-scoped graph validation, state-aware Dijkstra, deterministic ties, route instructions, and the read-only route calculation POST. Supported fastest and conservative step-free routing. Shortest-distance requests explicitly return `DISTANCE_UNAVAILABLE`. The POST accepts simulation inputs without establishing airport clearance. |
| Automated suite | 56 passed, 0 failed, 0 skipped, including all 26 previously passing Chunk 2 tests. The suite exercised all six existing GET resources, the health endpoint, and the new route endpoint and error contract. |
| Mumbai gates | Both entrances reached all six gates after a simulated checkpoint transition. All 12 costs matched an independent Bellman–Ford oracle. All 12 ineligible requests were denied and all 12 routes were unreachable after removing checkpoint transitions from the test graph. There were no restricted-area violations. |
| Facilities and accessibility | Both entrances reached all 20 landside facilities and all 41 facilities in the eligible screened scenario, for 40 and 82 successful combinations respectively. The 42 ineligible requests for screened facilities were denied as intended. All 99 BOM edges still have unknown step-free status, and the nontrivial step-free gate requests were unavailable. The fictional airport verified a step-free elevator route, faster one-way escalator routing, disconnected floors and terminals, and airport isolation. |
| Integration and build | Approved-origin POST preflights passed and the unapproved origin received no CORS grant. Live localhost checks confirmed the original health response and routing responses, including 340 estimated seconds from Entrance A to Demo Gate A. Headless Chrome rendered **API connected**. The Vite production build passed. Smoke tests used a temporary database and browser profile. The project database checksum and modification timestamp were unchanged. |

**Limitations and status.** BOM remains an illustrative, single-floor dataset with no edge distances or reliable indoor GPS calibration. Screened-exit reset is verified in an isolated policy fixture only. Phase C final verification and the local commit are pending, task 1.2 remains deferred, and Chunk 4 has not started. No blocking failures remain. Additional expenditure was ₹0. The earlier overall planning estimate has not been revised.

### 13 December 2026 — Phase C final review and verification

| Check | Newly verified result |
| --- | --- |
| Review and correction | Reviewed the 13 Phase B files. The selected-airport graph validates positive weights, ownership, direction and checkpoint rules before routing. Dijkstra preserves parallel edges, skips obsolete heap entries and reconstructs routes from the exact predecessor edges. The Bellman–Ford test oracle builds allowed transitions from raw fixture records independently of the production route. Fixed malformed UTF-8 handling on the route endpoint so it returns structured HTTP 422 `INVALID_REQUEST`. The initial regression case and smoke attempt exposed the HTTP 400 response. The corrected case passed in the final suite and live smoke test. |
| Automated suite | Final rerun passed 56 tests with 0 failures and 0 skipped. The 26 Chunk 2 regression tests also passed in a separate rerun, including connectivity and bypass checks. |
| Mumbai gates | All 12 eligible routes succeeded, crossed an authorized checkpoint, and matched the independent minimum-cost oracle. All 12 ineligible requests were denied. Removing both authorized checkpoint edges from the test graph made all 12 gate routes unreachable. No restricted-area violations occurred. |
| Facilities and accessibility | Verified 40 successful landside facility combinations, 82 successful eligible combinations, and 42 denied ineligible requests for screened facilities. All 99 BOM edge accessibility statuses remain unknown. Nontrivial step-free and shortest-distance requests returned explicit unavailable responses. The fictional multi-floor fixture returned a 35-second fastest escalator route and a 50-second step-free elevator route. |
| Dataset integrity | BOM remained unchanged at 1 airport, 1 terminal, 1 floor, 51 nodes, 99 directed edges, 28 categories and 41 facilities, including 2 entrances, 2 checkpoints and 6 gates. Distances and geographic calibration are unavailable. The database schema, dependency manifests, and frontend source are unchanged. |
| Live API and frontend | Checked ports before startup. Live health, all six GET resources, route calculations and structured errors passed. Both approved origins passed POST preflight. The unapproved origin received no CORS grant. Headless Chrome showed **AeroGuide** and **API connected**. The Vite production build passed. The temporary smoke database was unchanged by requests. The project database checksum and modification timestamp matched before and after both smoke attempts. |

Estimated gate times from the final rerun, in seconds:

| Entrance | Gate A | Gate B | Gate C | Gate D | Gate E | Gate F |
| --- | --- | --- | --- | --- | --- | --- |
| A | 340 | 340 | 340 | 365 | 365 | 365 |
| B | 315 | 315 | 315 | 340 | 340 | 340 |

**Local status and limitations.** Chunk 3 passed final verification. Task 1.2 remains deferred and Chunk 4 has not started. The Mumbai graph is an illustrative single-floor demonstration with no production screened-exit transition. Reset behavior is covered by an isolated policy fixture. Eligibility and screening remain simulated. The exact Phase A completion date is unconfirmed. Additional expenditure was ₹0.

**Estimated overall effort completed is about 20%.** This revises the approximate 15% estimate after Chunk 2 by roughly five percentage points for the routing engine, route API, instruction generation, and their verification. Interactive maps, passenger interfaces, later integrations, and deployment still account for most of the remaining effort. The estimate is a planning judgment independent of chunk or test counts.

## Chunk 4 work log

### Phase A — approved frontend and indoor map design

Phase A covered design only. The approved design uses a desktop-first workspace and Leaflet with CRS.Simple and SVG. The exact Phase A completion date is unconfirmed.

### 13 December 2026 — Phase B Run 1

| Milestone | Result |
| --- | --- |
| 4.2–4.3 | Completed the guest workspace, dynamic airport/terminal/floor selectors, and locally bundled Leaflet 1.9.4 schematic. Verified automatic selection in the singleton catalog case. |
| 4.4–4.5 | Completed manual route planning, preferences, passenger simulation, current-location fallback, route lines and segment-linked directions. Live BOM routes returned 340 estimated seconds from Entrance A to Gate A, 340 from Entrance B to Gate F, and 15 from Entrance A to Landside West. Ineligible gate routing, unsupported preferences, zero-edge routes, and swapped endpoints behaved as expected. |
| 4.6 | Headless Chrome passed at desktop 1366 × 768 and 1920 × 1080, and mobile emulation 360 × 800 and 390 × 844. Verified map controls, desktop mouse and keyboard interaction, touch pan and pinch, floor switching, delayed-response rejection, and route retention across the fictional multi-floor itinerary. No physical mobile device was tested. |
| 4.7 navigation verification | All 56 backend tests and 7 frontend unit tests passed with no failures or skips. Live Chrome verified the workspace and routing with non-loopback requests blocked, and the Vite production build passed with local Leaflet JavaScript, CSS and embedded assets. Temporary SQLite data and a temporary browser profile were used. The project database and BOM dataset checksums and timestamps remained unchanged. |

**User verification.** The user manually tested AeroGuide on their Windows laptop and confirmed that navigation worked satisfactorily and that the design was minimal.

The Mumbai schematic remains illustrative and covers Terminal 2, Level 4 only. Reliable indoor calibration and distance optimization remain unavailable. The demo does not request GPS for the uncalibrated floor. The 99 BOM edges still have unknown step-free status.

**Run order.** Run 1 completed milestones 4.2–4.6 and the navigation-related parts of 4.7. Run 2 covers approved but pending milestone 4.1 authentication and the remaining authentication-related 4.7 verification. It starts only on the explicit instruction "start login". Phase C and Chunk 5 remain pending. Task 1.2 is deferred. Additional expenditure was ₹0. The official approximate overall effort estimate remains 20%.

**Local checkpoint.** Run 1 was committed as `658b5748748bda02e2fc71501c77485e47201a09` (Add interactive indoor map and navigation). This is the Run 2 baseline.

### 13 December 2026 — Phase B Run 2 implementation and verification

| Check | Newly verified result |
| --- | --- |
| 4.1 accounts and dashboard | Added login, registration, guest Home, read-only My Profile and a shared application shell. Both modes use the existing Airport Navigation workspace. Added two tables, `users` and `auth_sessions`, and four auth endpoints. Credentials use standard-library scrypt and sessions use hashed tokens. No dependencies were added. |
| 4.7 automated verification | Backend unittest passed 72 tests, including the existing 56. Node passed 11 frontend tests, including the existing 7. Neither suite reported failures or skips. Tests covered registration, credential validation, rate limiting, CSRF and CORS, session expiry and revocation, guest access, routing and existing APIs. |
| Chrome on loopback | Verified first-visit Login, registration, successful and failed login, HttpOnly cookie policy, refresh restoration, profile, logout revocation, guest mode and back/forward navigation. A temporary database recorded one synthetic account and two revoked sessions. Guest entry added neither an account nor a session. |
| Layout and map | Chrome passed at 1366 × 768 and 1920 × 1080 desktop and 360 × 800 and 390 × 844 mobile emulation. Verified no horizontal overflow, one map instance, marker and route controls, desktop keyboard and mouse, mobile touch pan and pinch, and the fictional multi-floor trip. No external HTTP requests or uncaught browser errors were observed. Physical mobile testing remains pending. |
| Mumbai navigation | Verified Entrance A to Gate A at 340 estimated seconds, Entrance B to Gate F at 340, and Entrance A to Landside West at 15. Ineligible screened-gate requests were rejected and eligible routes retained simulated checkpoints. Account sign-in did not grant screened access. |
| Build and data | Vite production build passed. Leaflet 1.9.4 JavaScript, CSS and images remained bundled locally. Startup added only the auth tables to a temporary copy of the pre-auth project database and preserved the existing rows and definitions in all ten airport-related tables. The original database and Mumbai dataset checksums and modification timestamps matched their fresh pre-verification snapshots. |

**Status.** Run 2 completed local verification. Chunk 4 stays open for Phase C. Chunk 5 has not started. Task 1.2 remains deferred. The official approximate effort estimate remains 20% until Phase C. Additional expenditure was ₹0.

**Limitations.** Email ownership verification and password recovery remain outside this scope. The process-local rate limits reset on restart and are separate per worker. Public deployment requires an account-persistence and cookie-origin review. The Mumbai map and travel times are illustrative.

### Phase C — user-reported Windows laptop verification

The user confirmed, “All 11 manual laptop verification checks for Chunk 4 Run 2 passed. Proceed to Phase C.” The exact date of the manual testing is unconfirmed.

1. Login appeared on first launch.
2. Registration worked with a test email.
3. The Home dashboard opened after registration.
4. My Profile showed the correct account details.
5. The session remained active after refresh.
6. Logout worked.
7. Login worked with the registered account.
8. Continue as Guest worked.
9. Airport Navigation worked in guest mode.
10. Airport Navigation worked while signed in.
11. The design and layout were satisfactory for the current development stage.

The core project concept and workflows will remain consistent. The current design, colours and layout are provisional. The user has yet to show the application to the project teammates, and their feedback may lead to substantial visual changes. Laptop functionality remains mandatory. Mobile responsiveness is secondary.

### 13 December 2026 — Phase C final review and verification

| Check | Newly verified result |
| --- | --- |
| Security review | Reviewed scrypt parameters, random salts, constant-time verification, account uniqueness, credential errors, rate limits, session token hashing, expiry, revocation, CSRF and credentialed CORS. Tightened the insecure cookie exception to require both a loopback server and client, and rejected ambiguous body-length headers on credential requests. Added two backend regression tests. |
| Automated suites and production build | 74 backend and 11 frontend tests passed, including all 83 Run 2 baseline tests. No tests failed or were skipped. Vite built successfully and Leaflet 1.9.4 JavaScript, CSS and images remained local. The built assets contained no synthetic test credentials. |
| Live API and Chrome | Health, all six airport GET resources, route calculation and approved and unapproved CORS cases passed. Chrome verified registration, successful and failed login, localhost cookie attributes, profile access, session restoration, server-side logout revocation, a superseded session check during logout, guest entry, and browser back/forward navigation. Guest entry created no account or session. |
| Navigation and layout | Verified the guest and signed-in workspaces. Mumbai Entrance A to Gate A and Entrance B to Gate F each took 340 estimated seconds. Entrance A to Landside West took 15. Ineligible gate requests were denied and eligible routes retained simulated checkpoints. Account login did not grant screened access. Chrome passed desktop 1366 × 768 and 1920 × 1080 and mobile emulation 360 × 800 and 390 × 844. One map instance rendered, with mouse, keyboard, touch pan and pinch working and no horizontal overflow or external HTTP requests. |
| Data integrity | Fresh pre- and post-test checksums and timestamps matched for the actual SQLite file and Mumbai dataset. Restarting a temporary copy preserved all 12 table definitions and rows, including the existing accounts and sessions. The automated pre-auth database test separately confirmed that startup adds only the two auth tables. |

**Completion at the Phase C checkpoint.** Milestones 4.1–4.7 are complete. With the local checkpoint in place, the master roadmap has **7 of 14 completed tasks** and **4 of 10 chunks completed locally**. The master task count includes Chunk 1 tasks 1.1, 1.3, 1.4 and 1.5 plus Chunks 2, 3 and 4. Task 1.2 remains deferred. Chunk 5 has not started.

**Approximate overall effort completed is 30%.** This revises the Run 2 baseline estimate of 20% by roughly ten percentage points for the interactive indoor workspace, account security, application dashboard, integration and verification. It is a planning estimate. Later passenger features, integrations, final design work and deployment still account for most of the effort. Additional expenditure was ₹0.

**Remaining limitations.** Mumbai Terminal 2 Level 4 is illustrative, with no indoor GPS calibration, verified walking distances or nontrivial verified step-free routes. Email ownership verification and password recovery remain outside the current scope. Mobile verification used Chrome emulation. Public deployment needs durable account and session storage and deployment-specific cookie, origin, CSRF and rate-limit configuration. The visual design remains provisional pending teammate feedback.

## Chunk 5 work log

### Phase A — approved finder design

Phase A reviewed the routing and facility data and proposed an airport-scoped single-source search. The approved refinements require the current passenger simulation status beside Search and guidance that leaves the passenger in control when nothing is reachable. The exact design approval date is unconfirmed.

### 13 December 2026 — Phase B implementation and verification

| Milestone | Verified result |
| --- | --- |
| 5.1 backend | Added public category discovery and nearest-facility search. Shared the existing state-aware Dijkstra traversal with the route endpoint. Verified airport isolation, direction, screening transitions, destination scope, deterministic ordering and the unchanged 12-table SQLite schema. |
| 5.2 search inputs | Added database-driven groups and category search, the existing airport and manual location selectors, destination scope, and shared passenger-simulation controls. Chrome verified the current eligibility and screening text beside Search at both desktop sizes and directly below it at both mobile sizes. |
| 5.3 results | Verified ranked cards, paging and retry, zero-cost results and invalidation of stale responses. The unreachable guidance exposed no inaccessible result details, kept simulation settings unchanged and submitted no additional search. Empty scope and preference and network errors remained distinct. |
| 5.4–5.5 integration | Guests and signed-in users accessed the finder. Navigate resolved current catalog records and populated the planner once. Chrome verified manual route confirmation, map and directions, browser back/forward, refresh, desktop keyboard and mobile touch. No overflow, duplicate map instances or external HTTP requests were observed. |
| 5.6 tests and build | 83 backend tests and 18 frontend tests passed, with no failures or skips. The first Chrome pass timed out on the test harness's synthetic Enter event. The consolidated rerun with a complete keyboard event and explicit submit assertion passed at 1366 × 768, 1920 × 1080, 360 × 800 and 390 × 844. Vite built and retained local Leaflet JavaScript, CSS and images. |
| Mumbai and data integrity | An independent Bellman–Ford oracle agreed with the full landside and eligible facility rankings from Entrance A. Charging A returned at 55 seconds and eligible Charging B at 340 with a checkpoint. The starting entrance returned at zero. Landside gates and screened-to-landside destinations stayed unreachable. Step-free results remained limited to valid zero-edge matches, and shortest distance returned `DISTANCE_UNAVAILABLE`. Existing browser routes retained the 340, 340 and 15 second demo estimates. The project database and Mumbai dataset retained their original checksums and modification times, including after the initial Chrome timeout. A temporary database copy retained its schema, accounts, sessions and airport records. |

**Status.** Phase B passed local verification. Chunk 5 stays open for Phase C review and the local commit. The effort estimate remains 30% and task 1.2 remains deferred. Additional expenditure was ₹0.

**Limitations.** The Mumbai routes remain illustrative. Reliable indoor GPS, verified walking distances and nontrivial step-free routes remain unavailable for this demonstration. Mobile verification used Chrome emulation.

### 13 December 2026 — Phase B.1 interface and usability refinement

The user reported that the finder worked on their laptop and requested clearer sections and a less crowded page. The refined interface separates starting location, facility type and passenger status. It uses one searchable location control, quick category cards alongside the full category list, a collapsed advanced-settings summary and more prominent nearest-result cards. The current simulation status remains beside Search on desktop and directly below it on mobile.

The full automated suites passed with 83 backend and 20 frontend tests. The two new frontend tests cover the location picker’s matching and keyboard movement and check that category regrouping preserves individual choices. The final Vite build passed after correcting two JSX syntax errors. Chrome verified the refined controls at 1366 × 768 and 1920 × 1080 desktop and at 360 × 800 and 390 × 844 mobile emulation. A narrow-width layout issue in the search hint was corrected and the final run confirmed no horizontal overflow. Guest and account access, Mumbai rankings and screening, empty-state guidance, pagination, the planner handoff, and the existing map and directions all passed regression checks.

The original database and Mumbai dataset retained their checksums and modification timestamps, including during unsuccessful checks. Startup of a temporary copy preserved all 12 tables and their records. The backend, dataset and dependency manifests were unchanged by B.1.

**Status.** The refined interface awaits the user's laptop review. Phase C remains pending. The official effort estimate remains 30%. Teammate feedback and the final UI/UX redesign remain in Chunk 10. Additional expenditure was ₹0.

### Phase C — user-confirmed laptop verification

The user confirmed, “All 16 manual laptop verification checks for Chunk 5 Phase B.1 passed. I am satisfied with the refined interface.” The exact manual verification date is unconfirmed. This approval covers the current interface. Final branding, colours and UI redesign remain in Chunk 10.

1. Home and common navigation.
2. Guest access.
3. Searchable starting-location selector.
4. Landside charging search.
5. Eligible charging search.
6. Passenger simulation status.
7. Unreachable-facility guidance.
8. No automatic simulation changes.
9. Already here result.
10. Category selection and pagination.
11. Navigate action.
12. Route confirmation.
13. Current-location fallback.
14. Authenticated access.
15. Advanced search options.
16. Overall interface usability.

### 13 December 2026 — Phase C final verification

| Check | Newly verified result |
| --- | --- |
| Code review | Confirmed a shared state-aware Dijkstra traversal, deterministic ranking and pagination, airport and floor ownership, screening guards, restricted-node exclusion, zero-cost results and explicit unavailable distance and accessibility handling. The finder exposes no inaccessible result identities, cancels stale searches and leaves simulation choices with the user. The planner consumes the handoff once and waits for route confirmation. No application corrections were needed during Phase C. |
| Automated suites and build | 83 backend tests and 20 frontend tests passed with zero failures or skips. The Vite production build passed with Leaflet JavaScript, CSS and images bundled locally. |
| Live API and Chrome | Health, the six existing airport resources, facility categories, nearest-facility search and routing passed. Chrome passed at 1366 × 768, 1920 × 1080, 360 × 800 and 390 × 844. Guest and authenticated access, simulation status, advanced settings, keyboard and touch controls, pagination, unreachable guidance, manual confirmation, interactive maps, directions and the manual location fallback passed. No horizontal overflow, duplicate map instances or unexpected external HTTP requests were observed. |
| Mumbai regressions | Landside charging returned Station A only. Eligible charging returned A at 55 estimated seconds and B at 340 with a simulated checkpoint. A same-node entrance result showed Already here. Landside boarding-gate search returned no reachable facilities and left the simulation unchanged. The three existing navigation estimates were 340, 340 and 15 seconds. |
| Data integrity | The original SQLite database and Mumbai dataset retained their fresh pre-test SHA-256 checksums and modification timestamps. Startup against a temporary copy preserved all 12 tables and their contents, including accounts and sessions. |

**Completion at the Phase C checkpoint.** With the local checkpoint in place, **5 of 10 chunks** and **8 of 14 master tasks** are complete. The master task count includes Chunk 1 tasks 1.1, 1.3, 1.4 and 1.5 and Chunks 2–5. Task 1.2 remains deferred.

**Approximate overall effort completed is 35%.** The estimate adds about five percentage points to the Chunk 4 baseline for the facility finder, its integration, usability work and verification. It is an effort-based planning judgment. The multi-airport expansion, later passenger features and deployment still require substantial work. Additional expenditure was ₹0.

**Remaining limitations.** Mumbai geometry and travel times remain illustrative. Verified physical distances, verified nontrivial step-free routes and indoor GPS calibration are unavailable. Mobile verification used Chrome emulation. Official map permissions remain unresolved. Authentication deployment settings and durable account storage require later review.

### Next separate milestone — multi-airport expansion before Chunk 6

Official passenger map research is complete. The user approved the hybrid approach for Mumbai (BOM) T2, Delhi (DEL) T3 and Bengaluru (BLR) T2. It prioritizes original official maps with documented reuse permission and allows a clearly labelled illustrative alternative subject to approval. Original map permissions are pending. The separate milestone follows the Chunk 5 local checkpoint and leaves master task numbering intact.

#### B.2.3 — Mumbai map upgrade and reusable map infrastructure

Implemented and verified automatically. The user subsequently completed the initial laptop review and requested a more professional, realistic map with recognizable facility markers. The initial visual appearance was not approved. Mumbai Terminal 2 Level 4 displays original 1000 × 600 passenger artwork with dynamic facility markers, route endpoints, routes and selected directions. The normal map hides junctions and graph edges. The shared local asset manifest checks floor ownership, artwork and graph compatibility. Mumbai uses an explicit compatibility binding for its empty map key, and incompatible floors keep text directions available. The existing dataset, database records, APIs and routing rules were preserved.

| Verification | Observed result |
| --- | --- |
| Automated suites and build | 83 backend and 27 frontend tests passed, including all 103 baseline tests. Zero failures or skips on the final suites. Vite produced the local SVG, JavaScript and CSS. |
| Artwork and geometry | All 99 directed edges fit the SVG walkable areas and clear declared solid obstacles. The alignment test covers all 51 nodes and 41 facilities. The only paths across the illustrated screening divide are the two directed checkpoint transitions. Wide and portrait coordinate fixtures passed. |
| Mumbai regressions | Landside charging returned Station A only. Eligible charging ranked Station A at 55 estimated seconds and Station B at 340 with a simulated checkpoint. The three established route estimates held at 340, 340 and 15 seconds. The start-node entrance still returned Already here, and landside gate search returned no reachable facilities without changing the simulation. |
| Isolated Chrome and API | Passed at 1366 × 768 and 1920 × 1080 desktop and 360 × 800 and 390 × 844 mobile emulation. Verified local artwork and marker alignment, mouse, keyboard and touch map controls, route and step overlays, guest and account access, finder handoff, floor cleanup, development graph inspection, compatible legacy fallback and text-only routing with an unknown map key. No horizontal overflow, duplicate Leaflet instances or external HTTP requests were observed. The standard ports were occupied, so verification used separate loopback ports and a disposable database and profile. |
| Data integrity | Fresh SHA-256 checksums and modification timestamps matched before and after automated and Chrome verification for both the original database and Mumbai dataset. |

The map and travel times remain illustrative. Verified dimensions for real-world walking distances, verified nontrivial step-free routing and reliable indoor GPS calibration remain unavailable. Screening is simulated. Official map permissions remain pending. Delhi and Bengaluru have not been implemented. The next stage is B.2.4, Delhi, after review and approval. The overall effort estimate stays at **35%**. Five of ten chunks and eight of fourteen master tasks remain complete, with task 1.2 deferred. Additional expenditure was ₹0.

#### B.2.3.1 — Mumbai wayfinding artwork and facility pictograms

Implemented and verified automatically. The initial laptop review requested a more realistic terminal directory and clearer facility markers. The revised artwork uses light halls, distinct concourses and seating and service areas around the original passenger paths. Floor artwork is version `1.1.0` and the graph fingerprint is unchanged.

**User manual verification:** The user confirmed that all 12 manual laptop verification checks passed and explicitly approved the refined Mumbai map. The exact manual verification date and the individual checklist wording were not supplied.

The local icon registry covers all 28 facility categories, with a neutral fallback and ten provisional colour roles reused by the collapsible legend. Marker names and categories are available to keyboard and assistive technology users. Selecting a destination through a marker leaves route calculation and simulation settings under passenger control. Labels favor endpoints and active steps, and ordinary labels appear as zoom and available space allow. Blue routes and violet step highlights use white casing bounded in artwork units, with a single direction cue at close zoom where appropriate.

- **Automated checks:** 83 backend and 30 frontend tests passed, 113 total, with zero failures or skips. Alignment passed for all 99 directed edges, 51 nodes and 41 facility anchors, including clearance for route casing and artwork strokes. Only the two simulated checkpoint transitions cross the illustrated screening divide. Vite built successfully and bundled the SVG and Leaflet locally.
- **Chrome:** Desktop at 1366 × 768 and 1920 × 1080 and mobile emulation at 360 × 800 and 390 × 844 passed. Verified keyboard and touch marker selection, the legend, destination selection without automatic route requests or eligibility changes, route and step colours, map controls, account and guest access, facility handoff, and missing-map fallback. No horizontal overflow, duplicate map instances or external HTTP requests were observed.
- **Mumbai regressions:** Gate route estimates remained 340 seconds from A to Gate A and from B to Gate F. A to Landside West remained 15 seconds. Landside charging returned Station A only. Eligible charging returned A at 55 seconds and B at 340 with a simulated checkpoint. Same-node search showed Already here. Landside gate search returned no reachable facilities and preserved the simulation settings.
- **Integrity:** Fresh SHA-256 checksums and modification timestamps matched for the original SQLite database and Mumbai dataset before and after isolated Chrome testing. The database still has 12 tables. No dependencies or services were added, and additional expenditure was ₹0.

**Final verification for the local Mumbai checkpoint:** The full rerun passed 83 backend and 30 frontend tests, with zero failures or skips. Vite rebuilt successfully with the bundled Mumbai SVG. The alignment and facility finder regressions passed again. A separate run using a temporary database reproduced the 340, 340 and 15 second demonstration routes. The original database and dataset retained their SHA-256 checksums and modification timestamps during the rerun. Git and untracked-file whitespace checks passed for all 19 reviewed files.

The academic layout and travel times remain illustrative. Official map permissions, verified walking distances, nontrivial verified step-free routes and indoor GPS calibration are still unavailable. Physical mobile testing was not performed. Final branding, the floating directions panel, optional visual depth and additional animation remain in Chunk 10. B.2.3 and B.2.3.1 are being finalized together before any work on B.2.3.2. Overall progress remains 35%, with 5 of 10 chunks and 8 of 14 master tasks complete. Task 1.2 remains deferred.

#### B.2.3.2 — Facility information, Stage B

B.2.3 and B.2.3.1 were committed locally as `87298ff20caecc330f5d5ddf3beac01fbc04a363` after the user approved all 12 manual checks. After separate approval of the B.2.3.2 architecture and image inventory, Stage B added shared facility details to Navigation and Find Facilities. The frontend catalogue covers all 41 Mumbai facilities and 28 categories, with illustrative commercial ratings and sample INR menus. The panel closes on Navigate and when Find route starts. The existing planner and passenger simulation remain authoritative.

The 17 approved Wikimedia Commons sources were rechecked before downloading. Four images were retrieved, and two passed visual review and were bundled as local WebP files. The check-in and café photos were excluded because of identifiable people or prominent branding. Wikimedia blocked the remaining requests. The photo manifest preserves credits, licences and conversion notes. The app labels both photographs as representative, uses the waiting-area photo only for public seating and gate landmarks, and supplies original illustrations for the other facilities and menu items.

Focused verification passed 12 frontend tests, the Vite build and a guest Chrome check at one desktop and one mobile size. Chrome covered the photo and credits, illustrations, ratings, menu, facility switching, Escape and X, route confirmation and Finder handoff. The original SQLite database, Mumbai dataset and map SVG kept the same SHA-256 checksums and modification timestamps. Full Stage C verification and manual approval of B.2.3.2 are pending. Overall progress remains 35%, with ₹0 additional expenditure.

#### B.2.3.2 — Stage B.1 photograph completion

All 13 previously blocked Wikimedia thumbnails were retrieved. Nine of the original 17 photographs were excluded after visual review. The user approved six additions, which were bundled alongside the two unchanged Stage B photographs. The final eight local WebP files total 1,443,362 bytes. The washroom photograph is exclusive to men’s washrooms, while the five food and drink photographs resolve by menu item ID. Cappuccino and remaining facilities without suitable photos retain original illustrations. The espresso description remains coffee-only.

The grilled-cheese photo was cropped at the lower edge from 500 × 667 to 500 × 584 to remove clutter below the counter while preserving the sandwich and plate. The new WebP conversions, source links, creators and CC BY-SA 4.0 licences are listed in the attribution manifest and displayed with the representative-image labels.

Focused verification passed 32 frontend tests and the Vite production build. Chrome verified all eight photos, alternative text, credits and uncut display inside the panels at 1366 × 768, 1920 × 1080, 360 × 800 and 390 × 844. Failed facility and menu image requests produced their respective illustrations. Chrome observed no external runtime image requests. The original SQLite database, Mumbai dataset, map SVG and two retained WebP files preserved their SHA-256 checksums and modification timestamps. Stage C is pending. Progress remains 35%, with ₹0 additional expenditure.

#### B.2.3.2 — Stage C full regression

Stage C automated verification passed. Manual laptop verification and explicit user approval are pending. The complete suites passed 83 backend and 36 frontend tests, 119 total. The frontend total includes the 30 baseline tests and six facility-details tests. All 32 tests from the Stage B.1 focused run are included. There were zero failures, errors, skips or unexecuted tests in the full suites. Vite built successfully with the eight approved WebP files, totaling 1,443,362 bytes. Git whitespace checks passed.

Chrome verified all 41 details panels and Navigate actions across the 28 categories, all seven illustrative ratings, the sample menus, and all eight photos with credits and alternative text. Eleven facility panels use photos and thirty use illustrations. Five photo assets cover seven menu entries. Photo failure tests restored the category and item illustrations, and cappuccino remained illustrated. Desktop and mobile panels passed at 1366 × 768, 1920 × 1080, 360 × 800 and 390 × 844 with no horizontal overflow, duplicate maps, unexpected browser exceptions or external runtime HTTP requests. Opening details preserved the route, and Navigate and Find route closed the panel at the expected times. Focus restoration, keyboard, mouse and emulated touch passed.

The authenticated and guest flows passed, including registration, login, logout, session restoration and Finder handoff. Mumbai routes were 340 seconds for Entrance A to Gate A, 340 for Entrance B to Gate F, and 15 from Entrance A to Landside West. Finder charging results remained Station A only for landside access, and A at 55 and B at 340 under eligible departure. B required a simulated checkpoint. Unreachable and same-node results, stale responses, map tools, artwork compatibility and missing-map behavior passed. The 51 nodes and 99 directed edges still align with the approved map.

The original database, Mumbai dataset, map SVG and eight photo files retained their SHA-256 checksums and modification timestamps. The database integrity check and all 12 table counts matched. No production corrections were needed. The browser regression gained targeted details tests. Visual inspection of the existing photos found the public waiting-area image somewhat soft with bright highlights, though the seating remains clear. The restaurant photo has a soft background and a readable foreground. Both remain representative and were retained unchanged. Mobile verification used Chrome emulation. Progress stays at 35% and additional expenditure at ₹0.

#### B.2.3.2 — Stage C.2 approved photo and menu update

Manual review identified gaps in photographic coverage, repeated gate and seating imagery, and overlapping café and restaurant menus. The user approved the 42-photo inventory after the C.1 and C.1.1 research, including the duty-free concourse, examination room, ATM and currency counter. All 34 additions were acquired from their approved sources, and the eight retained files were preserved. The 31 facility photos cover 41 facilities across 28 categories. Three gate photos cover two gates each, and both public seating areas and the premium lounge have separate photos. The 11 menu photos cover five café items, five distinct Indian restaurant items and one food-court example. The approved INR prices, seven illustrative ratings and original illustration fallbacks are preserved.

The local WebP collection totals 6,537,754 bytes. Facility photos account for 4,972,676 bytes and menu photos account for 1,565,078 bytes. The numbered attribution manifest records sources, creators, licences, representative labels, edits and credits, including LERK's requested gate photograph title. The ATM crop excludes the donation box and passerby. The currency counter crop excludes posted rates and the commission claim. The lost-property photo omits the posted phone number and masks service hours and notices. The earlier grilled-cheese crop remains unchanged.

The seven focused frontend tests and the Vite production build passed. The build contains exactly 42 WebP files. Focused Chrome verification passed at 1366 × 768 and 1920 × 1080 desktop and 360 × 800 and 390 × 844 mobile emulation. It covered photo decoding, layout, credits, both sample menu cards, image-failure illustrations, all 41 facility destinations, panel dismissal, route preservation and the guest Finder handoff. There were no external runtime requests or uncaught browser errors. A verification rerun exposed a timing assumption in the test for restoring keyboard focus. The test now waits for the existing animation-frame callback and still requires focus to return to the original button.

The original SQLite database, dataset, SVG map and eight retained photos matched their pre-verification SHA-256 checksums and modification timestamps. SQLite reported a clean integrity check with 12 tables. Visual review found the retained Seating Area A photo softer and brighter than the new seating photo. The retained Restaurant A photo has a soft background. Both remain unchanged. The final full regression and manual approval remain pending. Overall progress stays at 35%, with ₹0 additional expenditure.

#### B.2.3.2 — Stage C.3 full regression

The user accepted the Stage C.2 implementation and authorized the full regression. The complete suites passed 83 backend and 37 frontend tests, 120 total, with zero failures, errors, skips or unexecuted automated tests. The frontend total includes the seven focused facility-details tests. The Vite build contained exactly 42 WebP files matching the approved source files byte for byte, totalling 6,537,754 bytes. All 41 facilities across 28 categories have their approved photo assignments, and all 11 menu items across the café, restaurant and food court have distinct photographs and approved sample prices. All seven illustrative ratings and accessible photo credits passed.

The initial full Chrome run caught a queued Leaflet resize measuring a canvas after React detached it. The map now checks canvas and instance ownership before processing resize and label callbacks. The smoke suite also checks photo decoding in signed-in Finder and map panels. After the correction the complete automated suites, production build and Chrome regression passed. Chrome passed at 1366 × 768 and 1920 × 1080 desktop and 360 × 800 and 390 × 844 mobile emulation. All 42 photos loaded, the original illustrations appeared on injected image failures, and Chrome reported no external HTTP requests or uncaught exceptions. The full run preserved panel dismissal, focus restoration, guest and signed-in access, Finder handoff and manual route confirmation.

Mumbai routing remained at 340 estimated seconds for Entrance A to Gate A and Entrance B to Gate F, and 15 seconds from Entrance A to Landside West. Landside charging returned A only. The eligible unscreened search returned A at 55 seconds and B at 340 with a simulated checkpoint. The 51 nodes, 99 directed edges, map alignment, restricted-area exclusions and checkpoint rules passed. The original SQLite database, dataset, SVG and all 42 photos retained their SHA-256 checksums and modification timestamps. SQLite integrity passed with the same 12 tables and record counts.

Visual inspection used actual desktop and mobile panel and menu renders. The retained Seating Area A photo has soft detail and bright window highlights. Restaurant A's retained photo has a soft background and a clear foreground. The subjects remain recognizable at panel size. The ATM, currency exchange and lost-property images keep their intended subjects while excluding the approved extraneous material and posted service details. Photos, ratings and menus remain representative or illustrative. Manual laptop verification and the Git commit are pending. Overall progress stays at 35%, with ₹0 additional expenditure.

#### B.2.3.2 — Stage C.4 Retail Store A photograph

The user reported that all 14 laptop checks passed and approved the existing functionality, photographs and menus apart from the Retail Store A image. The other manual verification results remain approved. The approved replacement for candidate No. 15 is [Memories & More at Amsterdam Schiphol Airport](https://commons.wikimedia.org/wiki/File:Memories_%26_More%2C_Schiphol_%282022%29_01.jpg) by Donald Trung Quoc Don (徵國單), under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The 960 × 540 preview was converted to WebP without cropping and retains the same licence. The previous RizaCPH souvenir shop photograph was replaced in place. The stable asset ID, facility assignment and illustration fallback were preserved.

The replacement is 185,936 bytes. The 42-file collection totals 6,500,676 bytes, and the build contains the exact approved WebPs. All 83 backend and 37 frontend tests passed, with zero failures, errors, skips or unexecuted tests. Isolated Chrome checks passed on the map and Finder at both desktop and both emulated mobile sizes. The replacement and its credit were visible, manual route confirmation and the photo-failure fallback passed, and Chrome recorded no external runtime requests or uncaught errors. Git whitespace checks passed.

Before-and-after SHA-256 checksums and modification timestamps matched for the other 41 photos, original SQLite database, dataset and map SVG. SQLite integrity passed with 12 tables. Renewed manual visual approval applies to Retail Store A. Stage D pre-commit verification remains pending. Progress stays at 35%, with ₹0 additional expenditure.

#### B.2.3.2 — Stage D.1 final pre-commit verification

The user confirmed that all 14 original manual laptop checks and all three Retail Store A replacement visual checks passed, for 17 checks across both approval stages. The user explicitly approved the complete facility details feature, all 42 representative photographs including the final Retail Store A replacement, the illustrative ratings and the separate sample menus. The manual verification dates are unconfirmed.

Stage C.3 full regression and Stage C.4 replacement verification each passed 83 backend and 37 frontend tests. Stage D.1 reran both suites with the same result: 120 passed, zero failures, errors, skips or unexecuted tests in the full automated suites. The Vite build contains all 42 approved WebP photographs byte-for-byte, totalling 6,500,676 bytes. Isolated API checks reproduced the 340-second Gate A and Gate F routes, the 15-second landside route, and the 55-second and 340-second eligible charging results with the required simulated checkpoint for Charging Station B. The existing Chrome and manual results apply to this unchanged application code.

Stage D.1 verified the 55 intended paths and found the Git index empty. SHA-256 checksums and modification timestamps matched for the original SQLite database, Mumbai dataset, map SVG and all 42 photographs. A read-only integrity check passed for the original 12-table SQLite database. Stage D.1 verification is complete. Separate approvals for Git staging and committing are pending. Estimated overall progress remains 35%, with ₹0 additional expenditure.

#### B.2.3.2 — Stage D.2 staging and review

Stage D.1 completed with all 120 automated tests passing, all 17 manual checks approved and all 45 protected files preserved. The user authorized staging the exact 55 reviewed project files. Stage D.2 staging and review is in progress. Separate approval for the Git commit is pending.

#### Future Delhi and Bengaluru map requirements

Design independent map shapes, terminal layouts and navigation graphs for Delhi and Bengaluru. Give Delhi a wide, branching terminal concept and Bengaluru a garden-inspired, interconnected terminal concept. Develop each airport's geometry and graph independently of Mumbai, including its corridors, junctions and facility placement. A renamed, recoloured or geometrically duplicated Mumbai map is outside the approved design. These preliminary concepts are academic demonstrations. Verified airport blueprints are a separate source of layout information.

Preserve the approved Mumbai map and the shared Leaflet architecture, facility icons, routing engine, authentication and application functionality. Keep the academic demonstration disclaimer on all independently created layouts until authorized official maps become available.

#### B.2.4 — Delhi Terminal 3 departures demonstration

The ninth local commit, `76c336ab3b4d3730c7845a47fc51668d55c664f7`, sealed the approved Mumbai facility details and photograph work. The user approved the Delhi outline in B.2.4.A. B.2.4.B implemented an independent U-shaped terminal on a 1600 × 1000 SVG with 55 nodes, 108 directed edges and 35 facilities across 24 shared categories. The hall, two entrances and public spine connect at two simulated checkpoints to a screened cross-concourse and two piers with six demonstration gates. The open gap has no walkway. The existing map manifest and airport-scoped API serve Delhi through the Navigation and Finder selectors. The academic disclaimer remains visible.

Delhi facility details use separate facility IDs, seven illustrative commercial ratings and the shared café, restaurant and food court sample menus with eleven distinct menu photographs. The existing photograph catalogue supplies representative photographs, credits and illustration fallbacks. All 42 WebPs remain byte-identical and total 6,500,676 bytes. The production Vite build contains one copy of each.

B.2.4.C passed 87 backend and 40 frontend tests with zero failures, errors or skips. The independent route oracle matched all 12 eligible entrance-to-gate routes. Each simulated checkpoint independently reaches both piers. With both disabled, unscreened passengers cannot reach any gate. Delhi geometry tests cover all nodes, facility anchors and directed edges, including the route casing and obstacle clearance. Mumbai retained its 51 nodes, 99 directed edges, 41 facilities and 28 categories. Isolated API tests reproduced its 340-second Gate A and Gate F routes, 15-second landside walk, and 55-second and 340-second eligible charging results with the required checkpoint for Charging Station B.

Isolated Chrome passed at 1366 × 768, 1920 × 1080, and mobile emulation at 360 × 800 and 390 × 844. Checks covered map and touch controls, keyboard activation, facility details, menus, credited photos, route highlights, airport switching, Finder handoff and authenticated access. No unexpected external requests, uncaught exceptions, duplicate maps or horizontal overflow were detected. The isolated SQLite backup preserved all original rows, and before-and-after SHA-256 hashes and modification timestamps matched for all 45 protected files. The original database passed integrity checks with its 12 tables. The README records the Windows review commands and temporary database procedure.

The user subsequently passed all 18 original Delhi laptop checks and approved the terminal design and existing functionality. B.2.6 combined airport selection and integration remain pending. Bengaluru is planned to offer equivalent facility details, illustrative commercial ratings and separate sample menus using the approved shared photos, with its own independently designed garden-inspired terminal and navigation graph. Overall estimated progress remains 35%, with ₹0 additional expenditure.

#### B.2.4.E — Delhi landside charging

Manual review identified the missing landside charging option. Added **Landside Charging Station** beside the public circulation spine near Central Hall Seating. Delhi now has 36 facilities, 56 nodes and 110 directed edges. The station uses the shared charging icon, illustrative description, representative photograph and credits. The approved SVG and screened West Pier Charging Station remain unchanged. The map fingerprint was updated for the single new anchor and its two directed links.

All 89 backend and 41 frontend tests passed with zero failures, errors or skips. The route oracle and geometry checks passed. From both entrances, landside searches return the new station only. Eligible unscreened searches rank it first and mark the screened station as requiring a simulated checkpoint. Focused isolated Chrome checks confirmed both details entry points, representative credits, Finder ranking, manual route confirmation and unchanged passenger eligibility. Chrome also confirmed that the accessible washroom, drinking water, seating, ATM and information desk markers render. The backend verified that all five are discoverable and reachable from both entrances without a checkpoint.

The production build passed with all 42 unchanged WebP photographs totalling 6,500,676 bytes. Before-and-after SHA-256 hashes and modification timestamps matched for all 45 protected files. Repeated startup seeding on a backup of an earlier Delhi review database inserted only the new facility, its node and two edges. The earlier review database was preserved. The original SQLite database passed its read-only integrity check.

Manual approval of the new station is pending. Bengaluru's independently designed illustrative terminal must include at least one landside and one screened charging station. Overall estimated progress remains 35%, with ₹0 additional expenditure.

## Chunk 10 planned internal milestones

| Milestone | Planned work |
| --- | --- |
| 10.1 | Collect feedback from project teammates. |
| 10.2 | Finalize UI/UX design, colours and layout. |
| 10.3 | Implement approved visual design changes. |
| 10.4 | Implement the PWA. |
| 10.5 | Run final functionality and responsiveness testing. |
| 10.6 | Deploy the application. |
| 10.7 | Confirm readiness for the final laptop demonstration. |

These are internal milestones within Chunk 10. The original master roadmap and task numbering still apply.
