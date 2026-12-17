# AeroGuide Architecture

## Implemented in Chunk 1

| Component | Responsibility |
| --- | --- |
| Browser frontend | Displays the AeroGuide landing page. Requests the backend health endpoint and shows the connection status. |
| FastAPI backend | Serves `GET /api/health` and checks the database. Returns HTTP 200 when SQLite responds and HTTP 503 if SQLAlchemy reports a database error. |
| SQLAlchemy and SQLite | Opens a connection to `backend/aeroguide.sqlite3` and runs `SELECT 1`. SQLite creates the file on first connection. The query requires no application tables. |

Vite serves the development page on port 5173 and FastAPI listens on port 8000. Browsers treat different ports as different origins. FastAPI allows GET and POST from the two local frontend origins, `http://localhost:5173` and `http://127.0.0.1:5173`. The frontend still uses the health endpoint directly.

The database path is calculated from the backend source location, so it does not depend on the terminal's working directory. A single local SQLite file keeps setup lightweight. The file and generated build outputs are excluded from Git.

## Implemented in Chunk 2

The ten SQLAlchemy tables store airports, terminals, floors, navigation nodes, navigation edges, facility categories, facilities, emergency contacts, airport procedures, and feedback reports. The schema supports multiple airports, terminals, and floors. A facility inherits its airport and floor from its node. Composite foreign keys compare the airport and record ID together for floors, nodes, and edge endpoints. SQLite foreign key enforcement is enabled on each application connection.

One edge represents one direction. The graph supports walking, stairs, elevators, escalators, and checkpoint transitions. An edge stores estimated seconds and can carry a separately labeled distance. A floor's normalized coordinates refer to its own schematic. Step-free status, access zones, and verification information are available to later routing and map phases.

The seed service checks relationships that span several rows. A walk stays on one floor and in one zone. Floor changes stay within a terminal and zone. A landside-to-screened transition starts at a checkpoint facility and crosses through a directed checkpoint edge. Public API results omit restricted locations and their connections. These are rules for the academic graph. Actual passenger eligibility and screening are outside the application in this phase.

FastAPI creates missing tables at startup, then reads each airport's separate dataset bundle. Additional airports can be added as separate bundles. Startup inserts missing IDs in one transaction and checks that existing rows retain compatible identity and ownership. Insert-only seeding leaves existing values in place when bundled data changes. The SQLite file can be rebuilt from the bundled data after loss. Feedback and database-only changes cannot be recovered automatically.

The Mumbai demonstration covers one floor, Terminal 2 Level 4. It includes elevator, escalator, and stair landings and has no inter-floor navigation routes. The original normalized schematic and facility positions are illustrative and not to scale. Walking distances are unverified, travel times are illustrative estimates, and reliable indoor GPS calibration is unavailable for this demonstration. A second fictional airport is used only in isolated tests. See [README.md](README.md) for the bundle layout and API paths.

## Implemented in Chunk 3, Phase B

The route router validates requests and uses the existing SQLAlchemy session to load one airport graph. The loader validates ownership, floor and access-zone transitions, and edge attributes. The passenger graph contains a node lookup and sorted outgoing-edge lists, including any valid parallel edges. Restricted nodes and their incident edges are excluded.

Dijkstra uses a Python `heapq` min-heap keyed by accumulated cost and the state `(node_id, screening_state)`. It skips obsolete queue entries and stores each improved state's predecessor and exact edge. Stable destination and edge ordering, together with retaining the first equal-cost predecessor, make the result repeatable. The search uses `O((V + E) log(E + 1))` time and `O(V + E)` space for `V` states and `E` transitions, including heap entries. The graph loader sorts each node's outgoing list once per graph load.

Eligibility is a simulated passenger attribute. Screening state changes only at a permitted directed checkpoint, or starts screened when the request explicitly supplies a consistent screened location and eligible scenario. The current graph format has no permitted screened exit. An isolated policy fixture verifies the unscreened reset rule for a future explicitly authorized exit. Neither simulation input is an airport credential.

Fastest routing sums estimates in seconds. Step-free routing applies the same access rules and minimizes time over explicitly step-free connections. Shortest-distance requests return an unavailable response. A successful route reports distance only when every traversed edge has a suitable value. Instructions use node labels and edge kinds and carry inclusive edge index ranges. Checkpoint steps and floor changes remain separate from walking groups.

The engine follows supported connections across floors and handles disconnected terminals without inventing transfers. Isolated fictional fixtures verify airport separation, directed inter-floor routing, and step-free elevator selection. The API accepts node IDs for manual routing today. A future frontend can resolve and confirm a current-location node before requesting a route. The Mumbai demonstration has one modeled floor and no reliable geographic calibration, edge distances, or known step-free edge status. See [README.md](README.md) for the API example and test command.

## Implemented in Chunk 4, Phase B Run 1

Run 1 opened the guest navigation workspace directly. On desktop it places the planner, indoor map and directions side by side. Mobile stacks them and offers an opt-in Explore Map mode for touch gestures.

React owns the catalog selections, route draft, and selected instruction. The API service uses the existing localhost endpoints. Abort controllers and route request identity checks keep superseded responses from replacing the current view. A change of airport or terminal clears incompatible route inputs. Viewing another floor within an itinerary retains the route. The backend remains authoritative for route calculation and academic screening rules.

Run 1 established the Leaflet CRS.Simple workspace, the normalized-coordinate convention and separate SVG layers for routes and the selected instruction. A cross-floor edge is represented by a landing on each relevant floor. The map observes container size changes and removes its instance and listeners on unmount. B.2.3 later replaced the passenger-facing graph view with local artwork.

The route panel uses the response’s inclusive edge ranges and node indexes to synchronize manual step selection with the map. The current BOM graph has one floor, no measured distances, and unknown edge accessibility. The location adapter checks for calibration and a verified resolver before using browser geolocation. BOM falls back to manual selection before a permission prompt.

## Implemented in Chunk 4, Phase B Run 2

Login and Registration are standalone pages. Home, Airport Navigation and My Profile share a responsive header, account menu and content layout. The Home dashboard uses the API catalog and shares its selected airport with Navigation. React uses the browser History API for page changes and back/forward navigation. The installed Vite server serves these paths on refresh. My Profile renders only after session resolution for an authenticated user. The map, routing controls and directions remain in the Run 1 workspace.

The startup session check reads `GET /api/auth/me`. Authentication transitions cancel or disregard superseded session checks. Logout clears client account state after server revocation succeeds. The frontend checks expiration and rechecks on returning to a visible tab. The only persistent browser storage entry is an optional guest flag. Airport selection and passenger simulation are independent of the account.

The existing startup initializer creates two additional tables. `users` stores a UUID, full name, normalized unique email, password hash, and creation and update timestamps. `auth_sessions` stores a UUID, user foreign key, unique SHA-256 token digest, and creation, expiration and optional revocation timestamps. The user foreign key and expiration are indexed. Timestamps are integer seconds since the UTC Unix epoch. The existing airport schema stays intact and authentication adds no seed accounts.

The password hash uses Python's scrypt with `N=131072`, `r=8`, `p=1`, a fresh 16-byte random salt, and a 32-byte result. The stored string includes a format version. Verification uses a constant-time digest comparison and performs comparable work for an unknown email. Password length is capped at 256 characters, JSON bodies at 8 KiB, and two concurrent derivations cap hashing memory use. The process-local limiter allows 20 login and 8 registration requests per minute per peer IP. Its counters reset on restart and are independent across workers. Traffic behind a shared proxy may share a rate window.

Each successful registration or login creates a fresh 256-bit random token and revokes any active session supplied with that request. The new token reaches the browser only in the host-only `aeroguide_session` cookie, with `Path=/`, `HttpOnly`, `SameSite=Lax` and an eight-hour maximum age. The server rejects expired and revoked sessions. `Secure` is the default. The local HTTP exception requires `AEROGUIDE_LOCAL_HTTP_AUTH=1`, a loopback URL and loopback server and client addresses. The browser includes credentials in auth API requests. Credentialed CORS allows responses to be read by approved frontend origins. Independent server-side origin and `X-AeroGuide-Request: 1` checks protect all auth mutations against CSRF. Login and registration require a single bounded JSON content length.

Email ownership verification and password recovery are outside this scope. Before public deployment, review SQLite account and session persistence, expired and revoked session retention, distributed rate limiting, and the cookie, CORS and CSRF configuration for the deployed domains. Losing the SQLite file loses users and sessions. Airport data bundled in Git can be seeded again.

## Implemented in Chunk 5, Phase B

The public finder endpoints read the existing facility, category, node, floor and terminal tables. Category discovery is scoped to public facilities in the airport. Presentation groups expand to the category IDs present in that airport, including individual records for each washroom type. Dedicated destination filters narrow candidate facilities. Graph traversal still uses the full airport graph, which allows a route to pass through a different floor where a valid connection exists. SQLite keeps the same 12-table schema.

The routing service exposes a shared iterator over settled Dijkstra states. The route endpoint stops at its first settled destination state. A facility search stops after settling the first state for every candidate node or emptying the heap. Both use the same strict cost improvement, stable edge order and screening transitions. Results sort by estimated seconds, case-folded facility name and facility ID. Facilities sharing a node remain separate ranked records. The finder reconstructs exact predecessor edges for the requested page to summarize distance, verification and simulated checkpoint use.

The search and rank cost is `O((V + E) log(E + 1) + F log F)` for routing states `V`, permitted transitions `E` and matching facility records `F`. Candidate retrieval and path reconstruction for the returned page add their own work. Every page runs a separate request. A step-free search with zero results can run a fastest reachability diagnostic to distinguish a general access or connectivity limit from a route-preference limit. That diagnostic never supplies substitutes for step-free results.

The shared passenger-simulation controls drive both the request and status beside **Search**. Reachability guidance reminds the passenger to review their settings and exposes no inaccessible result details. The finder never escalates passenger access. The page invalidates request identity whenever search inputs change and aborts stale searches and pagination. The planner receives a one-time handoff through application memory, resolves endpoints through the current airport catalog and waits for **Find route**. The existing route endpoint still decides access, calculates the path and supplies directions.

Phase B.1 separates the finder into location, facility type and passenger status sections. Its searchable location control selects the same catalog records as before. Presentation groups derive their members from returned category IDs, and the full category list remains available. Destination scope and preference sit in a collapsed disclosure with an active-settings summary. The presentation changes retain the existing finder state, API contracts, routing and planner handoff.

## Multi-airport expansion B.2.3 — Mumbai artwork and shared map assets

The local floor manifest records asset key, airport, terminal and floor IDs, display label, asset reference, size, format, version, graph fingerprint, verification, source, reuse permission, attribution and disclaimer. A separate build-time allowlist maps the asset reference to the bundled file. The resolver checks ownership and the current floor topology against the manifest. The SVG validator permits static drawing and text elements. Leaflet displays the artwork as an image, and the viewer checks its intrinsic dimensions before showing the map layers. A future raster image requires an explicit local allowlist entry and matching metadata.

For width `W` and height `H`, SVG uses `(W × x, H × y)`, Leaflet uses `[H × (1 − y), W × x]`, and the image bounds are `[[0, 0], [H, W]]`. Artwork, markers, endpoints, routes and instruction highlights share this coordinate system. Fitting, reset and panning use floor dimensions, and changing floor remounts the viewer and releases the old Leaflet instance. Passenger view hides the graph. A development query parameter enables it for alignment review.

The exact `bom / bom-t2 / bom-t2-l4` scope resolves its artwork even though the existing record has an empty `map_asset_key`. Other floors use explicit keys. Missing or incompatible definitions leave route planning and text directions available without map overlays. A load failure for the compatible Mumbai artwork can open a visibly labelled legacy schematic. No schema, data or initializer change is required.

The original 1000 × 600 artwork depicts public halls, an opening through the simulated screening boundary and a screened concourse. Alignment tests clip every directed edge against the walkable areas and obstacles declared inside the SVG. Replacing an asset requires updating its version, reviewing reuse terms and attribution, checking the entire graph and facility placement against the artwork, and updating the fingerprint when topology changes. Official reuse permissions are pending.

B.2.3.1 refines the floor artwork to version `1.1.0` and retains the existing graph fingerprint. A shared map icon registry maps category IDs to static vector paths and semantic colour roles and supplies the collapsible legend. The marker creates its pictogram with SVG DOM elements and exposes the facility name and category to assistive technology. Details reuse the planner's existing start and destination actions.

The label layout reserves room for controls and markers and prioritizes endpoints, active-step facilities, selection and key facilities before ordinary labels. Zooming in can reveal more labels. Route and selected-step strokes follow the original directed segments. Their white casing is bounded in artwork units, and at close zoom a single chevron can show direction on the longest segment of the selected step. Alignment tests include clearance for the casing and wall stroke. The map palette remains provisional. Final branding, the floating directions panel and optional depth effects remain planned for Chunk 10. Interactive 3D would require a separate review and approval.

## B.2.3.2 — Facility information

Navigation and Find Facilities render the same `FacilityDetailsPanel` from facilities already available in the current map or search result. The frontend catalogue uses airport and facility IDs for overrides, with shared category descriptions and a neutral fallback. That allows a later airport to add content without changing the backend schema or the bundled navigation graph. Existing map selection and the Finder handoff still set route inputs. Details close when a valid route calculation starts, and the route still requires manual confirmation.

Desktop details are non-modal. Mobile uses a native modal dialog with escape handling and focus restoration. The navigation grid resizes the existing map through its resize observer. Vite bundles only the local photo files referenced by the catalogue. The credits manifest records original licences and conversions, and the UI exposes credits beside each photo. Ratings, sample menu information and illustrations are display data independent of routing and search ranking.

The 42 approved local photos live under `frontend/src/assets/facilities/shared/` and `menus/`. Mumbai assigns 31 facility photos by stable facility ID, including separate gate pairs, seating areas and washroom categories. Menu photography resolves by stable item ID. The separate café and restaurant menus each use five photos, and the food court uses one. The category and menu illustrations remain available if a local photo fails to load.

The numbered attribution manifest records the creator, source page, licence, access date and modifications for each asset. Public-repository and web distribution must retain the source credits and applicable share-alike licences for adapted photographs. The eight retained photographs keep their original files and previously recorded edits. The 34 additions were optimized to WebP. Targeted crops remove unrelated material, and the lost-property photo obscures posted service details.

The Stage C.3 full Chrome regression passed after the Stage C.2 acceptance. It checked all 41 Mumbai facility destinations and all 42 local photos, including authenticated and guest details, manual route confirmation, focus restoration and photo-load failures. The run used temporary data and a disposable profile with external HTTP requests blocked. The current map instance and attached canvas are checked before a queued resize or label update runs, so a callback from a removed map cannot measure its former canvas.

Stage C.4 retained the asset ID and facility assignment for photo No. 15. The new 960 × 540 WebP depicts a Schiphol storefront and retains CC BY-SA 4.0 with source, creator and conversion credits. The final build contains 42 files totalling 6,500,676 bytes. The isolated retail browser test checked the map and Finder panels, manual route handoff and image fallback. The user approved the Retail Store A replacement after three manual visual checks. Git staging and commit approvals are pending.

## Multi-airport expansion B.2.4 — Delhi departures

Delhi uses a separate Terminal 3 bundle and an original 1600 × 1000 U-shaped SVG. Its 56 navigation nodes, 110 directed edges and 36 facilities define a public check-in hall, two one-way simulated checkpoints, a screened cross-concourse and two boarding piers with an open gap between them. The landside charging station branches from the public spine near Central Hall Seating. The shared map resolver checks the exact floor, dimensions and graph fingerprint. Geometry tests clip each edge against the authored walkable SVG areas and check route-casing clearance from obstacles, including the gap.

The departure area uses an internal numeric level key for database uniqueness and the published area label in the UI. The airport identity source verifies DEL and Terminal 3. All floor geometry, gate identifiers, locations and travel costs are illustrative. Geographic calibration, verified walking distances and verified step-free routes are unavailable.

The shared airport catalogue, map, routing and Finder APIs serve both airports. Delhi has its own facility records, photograph assignments and seven illustrative commercial ratings. The three sample menus and the local photographs and credits are reused. Search ranking uses permitted estimated route cost independently of ratings and menus. The normal local app seeds only the Mumbai bundle during this review phase. An explicit factory instance seeds both bundles into the SQLite backup described in the README, using the existing transaction and trusted loopback origin.

## Planned work

The approved multi-airport expansion is a separate milestone after the Chunk 5 checkpoint and before Chunk 6. It targets BOM T2, DEL T3 and BLR T2. Delhi's original design and functionality are approved. Manual approval for the added landside charging station, Bengaluru implementation and B.2.6 combined airport selection and integration remain pending. Bengaluru's illustrative terminal needs at least one landside and one screened charging station. The hybrid approach prioritizes authorized original passenger maps and allows explicitly approved illustrative alternatives.

Chunks 6–9 cover passenger assistance, ticket scanning, flight information and the chatbot. Chunk 10 covers teammate feedback and approved visual changes before the PWA, final testing, deployment and laptop demonstration readiness. The current visuals are provisional. Presentation, application state, API calls and backend logic remain separate to preserve the tested workflows during future redesign. See [PROGRESS.md](PROGRESS.md) for the approved roadmap and current status.
