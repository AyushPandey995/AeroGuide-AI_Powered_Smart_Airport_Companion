# AeroGuide

AeroGuide is a final-year Computer Engineering project for airport navigation and passenger assistance. The desktop-first workspace connects to the local API and displays the Mumbai Terminal 2 demonstration as an interactive indoor map.

Sign in with an AeroGuide account or continue as a guest. Both modes open the Home dashboard and offer the same airport navigation features. See [PROGRESS.md](PROGRESS.md) for the approved 10-chunk roadmap and verification results.

The current design, colours and layout are provisional. Chunk 10 includes teammate feedback and visual polish before final testing and deployment. Windows laptop functionality remains the priority, with responsive mobile layouts as a secondary requirement.

## Stack and prerequisites

- React displays the page. Vite runs the frontend development server and builds the finished files.
- Tailwind CSS supplies styling utilities.
- Leaflet uses CRS.Simple to display local floor artwork with SVG routes and direction highlights. The map uses no online tiles or external assets.
- FastAPI defines the HTTP endpoint. Uvicorn runs the FastAPI server.
- SQLite stores data in a local file. Python already includes SQLite. SQLAlchemy manages database connections.
- Git tracks changes locally.
- Use Python 3.13, Node.js compatible with Vite (20.19+ in the 20.x series or 22.12+), npm and Git. Package installation requires access to the npm and PyPI registries.

## Install on Windows

From the AeroGuide root, create the backend virtual environment if it is missing. A virtual environment keeps project packages separate from system Python.

```powershell
python -m venv backend\.venv
.\backend\.venv\Scripts\python.exe -m pip install --no-cache-dir -r requirements.txt
```

In a terminal opened at the AeroGuide root, install the frontend packages. This PowerShell PATH update applies only to the current terminal and assumes Node.js is installed in the Windows location verified for this workspace. If Node is already on PATH, skip the first line.

```powershell
$env:Path = 'C:\Program Files\nodejs;' + $env:Path
Set-Location frontend
npm.cmd ci --cache ..\.npm-cache
```

`npm.cmd ci` installs the dependency versions recorded in `package-lock.json`.

## Run and verify

In a terminal opened at the AeroGuide root, start the backend.

```powershell
Set-Location "C:\Users\ayush\Videos\AeroGuide\backend"
$env:AEROGUIDE_LOCAL_HTTP_AUTH = '1'
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

In a second terminal opened at the AeroGuide root, start the frontend.

```powershell
$env:Path = 'C:\Program Files\nodejs;' + $env:Path
Set-Location "C:\Users\ayush\Videos\AeroGuide\frontend"
npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

- Open [AeroGuide](http://127.0.0.1:5173/). A first visit shows Login. Choose **Register** or **Continue as Guest** to open Home, then select **Airport Navigation**. The shell shows **API connected** when the backend responds.
- [Health check](http://127.0.0.1:8000/api/health) should return HTTP 200 with `{"status":"ok","database":"connected"}`.
- [Interactive API documentation](http://127.0.0.1:8000/docs) is available while the backend runs.

From `frontend`, run `npm.cmd run build` to create the production files under `dist/`. Stop the development server before running `npm.cmd run preview`, which uses the same local port.

Use `127.0.0.1` consistently for the browser and API, and keep both servers running during the demonstration. The PowerShell environment setting applies to the backend terminal. The cookie requires HTTPS by default. The local exception requires a loopback URL and loopback server and client addresses. Leave this option off in a public deployment and review trusted origins, cookies, CSRF, rate limiting and durable account and session storage for the deployed domains.

### Laptop demonstration

1. Open AeroGuide in Chrome. Sign in or choose **Continue as Guest**, then open **Airport Navigation**. Select Mumbai Airport, Terminal 2, and Level 4 if the sole available options have not already been selected.
2. In **Plan a route**, set **Passenger Entrance A** as the start and **Demo Boarding Gate A** as the destination. Use the search fields or a map marker’s **Set as start** or **Set as destination** actions.
3. Select **Eligible departing passenger** and **Find route**. Gate A is in the screened zone. The map shows the directed route and **5 min 40 sec** of estimated travel time.
4. Use **Next step** to highlight the walk and simulated screening segments. Try **Fit floor**, **Reset map**, or zoom and pan. On a touch viewport, enable **Explore map** to pan and pinch, then disable it to scroll the page normally.
5. **Use current location** explains the missing indoor calibration and points to manual selection without prompting for GPS. Passenger settings simulate academic access rules and do not confer airport clearance.

After installing dependencies, both servers and the map run locally without external network access. The two loopback URLs refer to the laptop. Chrome mobile emulation can exercise the responsive layout without exposing a development server to a phone or the local network.

## Find Facilities

Open **Find Facilities** from Home or the common navigation. Guests and signed-in users use the same search. In **Where are you?**, select an airport, terminal and floor, then type a facility name or map point into **Starting location**. Use the arrow keys and Enter to choose a match, or select it with a mouse or touch. **Clear** removes your selection. The Mumbai demonstration uses manual selection because its indoor positioning is uncalibrated.

In **What are you looking for?**, choose a quick card such as **Washrooms** or use **View all categories** to select an individual category, including gates and floor access. **Passenger status** explains landside access and eligible departure. The simulation status next to **Search** shows the eligibility and screening state used for that request. If nothing is reachable, the page suggests reviewing those settings. Only the passenger can change them, and a new search requires another action.

**Advanced search options** defaults to all terminals and fastest routing. Open it to narrow results to a destination terminal and floor or choose a route preference. The collapsed control shows your current settings.

Results rank by estimated permitted travel time. **Already here** means the selected start and facility share a node. **Show more** adds the next page. A screened result can require a simulated checkpoint. **Navigate** opens the existing planner with both locations, preference and simulation filled in. Select **Find route** there to calculate the map route. Account sign-in has no effect on simulated screening access.

| Endpoint | Contract |
| --- | --- |
| `GET /api/airports/{airport_id}/facility-categories` | Distinct categories for public facilities in the selected airport, each with `id` and `name`. |
| `POST /api/airports/{airport_id}/facilities/nearest` | Read-only search using `start_node_id`, a non-empty `category_ids` list, optional `destination_scope` with `terminal_id` and `floor_id`, `preference`, `simulation`, `limit` and `offset`. A destination floor requires its parent terminal. IDs are capped at 128 characters and category lists at 64 entries. The default page size is 5, the maximum is 25, and the offset ranges from 0 to 10,000. |

```powershell
$search = @{
  start_node_id = 'bom-t2-l4-demo-entrance-a'
  category_ids = @('charging')
  preference = 'fastest'
  simulation = @{ eligibility = 'eligible_departure'; initial_screening_state = 'unscreened' }
} | ConvertTo-Json -Depth 3
Invoke-RestMethod 'http://127.0.0.1:8000/api/airports/bom/facilities/nearest' `
  -Method Post -ContentType 'application/json' -Body $search
```

The response includes `airport_id`, `outcome`, `preference`, `total_reachable`, `limit`, `offset`, `has_more`, `results` and `warnings`. Result records provide facility and category identity, node and floor context, estimated seconds, optional distance and its status, checkpoint requirements, and separate facility and route verification. Airport, node and scope lookup errors use HTTP 404. Invalid input, category or starting simulation returns 422. Graph unavailability returns 503. An empty successful search distinguishes `no_matching_facilities` from `no_reachable_facilities`.

Fastest is the default. Step-free search requires edges explicitly marked step-free and returns `NO_ROUTE_FOR_PREFERENCE` if only an ordinary route would reach a match. Mumbai has unknown edge accessibility. A same-node match can still return at zero seconds. Shortest-distance requests return `DISTANCE_UNAVAILABLE`. Both preference errors use HTTP 409. Facility category names carry no accessibility certification. Searches collect no location history and save no search data.

## Accounts and guest access

Registration asks for a full name, email address and password. The application trims and lowercases email addresses before checking uniqueness. Use 15 to 256 characters for a new password. Spaces and Unicode are accepted. Email ownership verification and password recovery are outside the current scope. **My Profile** shows your own account details and offers logout. Account sign-in has no effect on the simulated passenger screening controls.

The server creates an eight-hour session after registration or login. The browser restores it after refresh using the HttpOnly cookie. Logout revokes the session in SQLite. Guest mode stores only a preference flag in browser storage and creates no database account or session.

| Endpoint | Purpose |
| --- | --- |
| `POST /api/auth/register` | Create an account and session. Accepts `full_name`, `email` and `password` and returns HTTP 201. |
| `POST /api/auth/login` | Check `email` and `password`, then issue a fresh session. |
| `GET /api/auth/me` | Return the signed-in user's ID, full name, email and session expiration. Returns HTTP 401 when there is no valid session. |
| `POST /api/auth/logout` | Revoke the submitted session and clear the cookie. Returns HTTP 204. |

The browser sends authentication requests with credentials included. The three POST operations require a trusted `Origin` and the `X-AeroGuide-Request: 1` header to prevent cross-site request forgery. Login and registration expect JSON. Errors contain a code and a readable message. See [ARCHITECTURE.md](ARCHITECTURE.md) for cookie, hash and rate-limit details.

## Demonstration dataset

**BOM Terminal 2 — academic demonstration, illustrative and not to scale.**

The Mumbai demonstration covers Terminal 2, Level 4 only. The dataset contains one floor and has no inter-floor navigation routes. The elevator, escalator, and stair landings are modeled as points on that floor.

The airport identity and Level 4 reference come from official airport information. AeroGuide's independently drawn SVG uses the existing demonstration graph. The artwork, routes and facility positions are illustrative. Verified walking distances and verified nontrivial step-free routing are unavailable, and travel times are illustrative estimates. Passenger screening is simulated. Follow airport signage and staff instructions when travelling. [CSMIA airport site](https://csmia-mumbai.adaniairports.com/en/) · [Level 4 reference](https://csmia-mumbai.adaniairports.com/en/airport-facilities/information-desk)

The map uses relative schematic coordinates. Reliable indoor GPS calibration is unavailable for this demonstration, and the bundle leaves geographic coordinates and calibration empty.

Mumbai is currently the only implemented airport. The map shows facility markers and labels, route endpoints, the selected route and the current direction step. The graph inspection overlay is available in development at `/navigation?inspect-map=1`. If the floor's map is missing or incompatible, the planner, text directions and facility finder remain available. If the compatible Mumbai artwork fails to load, a labelled legacy schematic is available.

Open **Map legend** for the shared facility symbols, simulated screening, start and destination, and the blue route and violet direction step. Each facility category has a local pictogram and a map-specific colour. Select a marker by mouse, touch or keyboard to read its name and category or send it to the route planner. The planner waits for **Find route** and keeps the current simulation settings. At low zoom, the map prioritizes endpoint, active step and key facility labels. Other labels appear as space permits when zooming in, and marker names remain available on hover or focus.

Select a map marker or choose **View details** on a Find Facilities result to open facility information. On desktop it opens on the right. On small screens it opens in a modal sheet. **Navigate** places the destination in the planner and closes details. **Find route** also closes details when a route calculation starts. Guests and signed-in passengers use the same feature.

The 41 Mumbai facility panels use representative photography across all 28 categories. The six demonstration gates use three photographs, two gates each. Both public seating areas and the premium lounge have separate photos, as do the men’s, women’s and accessible washroom categories. Every photo shows a visible **Representative image** label and accessible credits. Photo sources, licences and edits are recorded in [photoCredits.js](frontend/src/data/facilities/photoCredits.js).

AeroGuide bundles 42 WebP files totalling 6,500,676 bytes. The 31 facility photos account for 4,935,598 bytes and the 11 menu photos for 1,565,078 bytes. Café A has a coffee and snack menu, Restaurant A has a separate Indian sample menu, and Food Court A has a vegetable rice example. The expandable menu cards show sample INR prices. Illustrations remain available as image-loading fallbacks. The photos depict examples and do not establish what is available at Mumbai Airport. Ratings and prices are academic demonstration content.

Stage C.4 replaces only the Retail Store A photo with a representative storefront from Amsterdam Schiphol Airport. All 120 automated tests and the Vite build passed again. Retail Store A passed isolated Chrome checks from both the map and Finder at both desktop and both mobile emulation sizes. The other 41 photos, original airport data and map passed integrity checks. The user confirmed all 14 original laptop checks and all three Retail Store A replacement visual checks. Git staging and commit approvals are pending.

Official map research covers Mumbai T2, Delhi T3 and Bengaluru T2. Official map reuse permissions are pending. Delhi has an independently designed Terminal 3 departures demonstration. Bengaluru remains planned.

## Review Delhi on Windows

The normal startup above continues to seed Mumbai only. For Delhi review, use an isolated copy of the current SQLite database. Dependencies must already be installed. These commands use backend port 8014 and the existing trusted frontend port 5173. If either port is occupied, leave the running server alone. A different frontend origin requires separate review.

For the charging update, a backup of the previous Delhi review database was successfully seeded twice. It gained only the new facility, its node and two directed edges. The map asset key is unchanged. Restarting the isolated backend on a compatible earlier review copy can apply those inserts. Use the fresh backup steps below if previous seed records or the loaded geometry conflict. Keep earlier review databases until cleanup is approved.

**PowerShell window 1**

```powershell
Set-Location "C:\Users\ayush\Videos\AeroGuide\backend"
$listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 8014)
try { $listener.Start() } finally { $listener.Stop() }
$original = (Get-Item -LiteralPath '.\aeroguide.sqlite3').FullName
$originalHash = (Get-FileHash -LiteralPath $original -Algorithm SHA256).Hash
$originalTime = (Get-Item -LiteralPath $original).LastWriteTimeUtc
$scratch = New-Item -ItemType Directory -Force -Path (Join-Path (Split-Path -Parent (Get-Location).Path) '.verify')
$env:AEROGUIDE_REVIEW_DB = Join-Path $scratch.FullName ('aeroguide-del-' + [guid]::NewGuid().ToString('N') + '.sqlite3')
$reviewDb = $env:AEROGUIDE_REVIEW_DB
.\.venv\Scripts\python.exe -c "import sqlite3, sys; from pathlib import Path; source=sqlite3.connect(Path(sys.argv[1]).as_uri()+'?mode=ro', uri=True); target=sqlite3.connect(sys.argv[2]); source.backup(target); target.close(); source.close()" $original $reviewDb
if ($LASTEXITCODE -ne 0) { throw 'SQLite backup failed' }
Write-Output $reviewDb
.\.venv\Scripts\python.exe -c "import os, uvicorn; from pathlib import Path; from app.database import create_database_engine; from app.main import create_app; uvicorn.run(create_app(create_database_engine(Path(os.environ['AEROGUIDE_REVIEW_DB'])), allow_insecure_auth_cookie=True), host='127.0.0.1', port=8014)"
```

`AEROGUIDE_REVIEW_DB` is a temporary PowerShell environment value read by the command above. The normal application does not use it. The explicitly supplied engine loads Delhi and Mumbai into the backup. The local HTTP cookie exception still requires a loopback connection.

**PowerShell window 2**

```powershell
Set-Location "C:\Users\ayush\Videos\AeroGuide\frontend"
$listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 5173)
try { $listener.Start() } finally { $listener.Stop() }
Invoke-RestMethod -Uri 'http://127.0.0.1:8014/api/health'
$airports = Invoke-RestMethod -Uri 'http://127.0.0.1:8014/api/airports'
$airports.iata_code
$env:VITE_API_BASE_URL = 'http://127.0.0.1:8014'
npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Expect `ok`, `connected`, `BOM` and `DEL` before Vite starts. Open [the local review in an incognito Chrome window](http://127.0.0.1:5173/). This keeps review cookies separate from your normal Chrome session.

1. Continue as guest or sign in with an existing account copied into the review database. Open **Airport Navigation** and select **Indira Gandhi International Airport (DEL)**. **Terminal 3** and **Departures demonstration area** should be selected automatically.
2. Explore both piers. Set **West Entrance** as the start and **Demo Gate E3** as the destination. Select **Eligible departing passenger** and click **Find route**. Check the simulated checkpoint, cross-concourse and step highlights. In **Landside only**, the route to the screened gate should be unavailable.
3. Open **East Hall Café**, **Cross-Concourse Restaurant** and **East Concourse Food Court** from the map. Check the separate expandable menus, illustrative ratings and sample-price notice. Open **Cross-Concourse Travel Shop** and check its representative photograph and credits.
4. In **Find Facilities**, select Delhi, set **East Entrance**, and search for **Café**. Open **East Hall Café** from the result, then select **Navigate**. Confirm the planner fills in the destination and waits for **Find route**. Switch to **Mumbai (BOM)** and check that the Delhi route and selections clear.
5. Locate **Landside Charging Station** on the public spine near **Central Hall Seating**. Open its details and check the representative photo, description and credits. Search for **Charging station** from each entrance in **Landside access only** and expect only the landside result. Select **Eligible departing passenger** and search again. Expect the landside station first and **West Pier Charging Station** second. Open the landside result, choose **Navigate**, then click **Find route** and confirm the route has no simulated checkpoint.

Stop both servers with **Ctrl+C** in their own windows and close the incognito window. In window 2, run `Remove-Item Env:VITE_API_BASE_URL`. In window 1, compare the original file and clear the temporary setting.

```powershell
$sameHash = (Get-FileHash -LiteralPath $original -Algorithm SHA256).Hash -eq $originalHash
$sameTime = (Get-Item -LiteralPath $original).LastWriteTimeUtc -eq $originalTime
if (!$sameHash -or !$sameTime) { throw 'The original database changed during the review window' }
Remove-Item Env:AEROGUIDE_REVIEW_DB
Write-Output "Review database retained at $reviewDb"
```

Use the normal commands in **Run and verify** to return to Mumbai. Keep the review database until approval to remove it. For later cleanup, check the printed path is the review file under `.verify` and that both review servers have stopped before removing that exact file with `Remove-Item -LiteralPath $reviewDb`.

## Read-only API

Open [the interactive API documentation](http://127.0.0.1:8000/docs) after starting the backend. The response includes verification information for maps, edges, and facilities, and access zones for graph and facility records.

| GET request | Returns |
| --- | --- |
| `/api/airports` | Airports and stable airport IDs |
| `/api/airports/{airport_id}/terminals` | Terminals in the airport |
| `/api/airports/{airport_id}/terminals/{terminal_id}/floors` | Floors in the terminal |
| Floor path + `/{floor_id}/navigation-nodes` | Passenger graph nodes on the floor |
| Floor path + `/{floor_id}/navigation-edges` | Directed passenger edges starting or ending on the floor |
| Floor path + `/{floor_id}/facilities` | Facilities with categories and destination nodes |

In the last three rows, the floor path is the URL in the preceding floors row. Unknown IDs or IDs that belong to another parent return HTTP 404. Restricted nodes, their edges, and their facilities are omitted from these responses. Screened locations in this academic dataset are labeled separately.

```powershell
Invoke-RestMethod 'http://127.0.0.1:8000/api/airports'
Invoke-RestMethod 'http://127.0.0.1:8000/api/airports/bom/terminals/bom-t2/floors/bom-t2-l4/facilities'
```

## Calculate a demonstration route

`POST /api/airports/{airport_id}/routes/calculate` calculates a route without writing to the database. Supply two passenger-visible node IDs from the same airport. The backend uses the same IDs whether they are selected manually or provided by a future location picker. GPS coordinates are not required or accepted.

```powershell
$route = @{
  start_node_id = 'bom-t2-l4-demo-entrance-a'
  destination_node_id = 'bom-t2-l4-demo-gate-a'
  preference = 'fastest'
  simulation = @{ eligibility = 'eligible_departure'; initial_screening_state = 'unscreened' }
} | ConvertTo-Json -Depth 3
Invoke-RestMethod 'http://127.0.0.1:8000/api/airports/bom/routes/calculate' `
  -Method Post -ContentType 'application/json' -Body $route
```

This verified localhost request returned HTTP 200, with these fields among the response:

```json
{
  "airport_id": "bom",
  "preference": "fastest",
  "estimated_travel_time_seconds": 340,
  "total_distance_m": null,
  "distance_status": "unavailable",
  "checkpoints": [{"node_index": 6, "edge_index": 6}],
  "accessibility": {"step_free_status": "unknown"}
}
```

The full response gives the ordered nodes, edges, floor and terminal IDs, verification statuses, and instructions. Instructions group consecutive walks and keep checkpoints and floor changes as individual steps. The zero-based edge index range includes both endpoints. A route starting and ending at the same node produces one arrival-state instruction and zero travel time.

| Preference | Behavior |
| --- | --- |
| `fastest` | Default. Minimizes estimated travel time over permitted edges. |
| `step_free` | Minimizes estimated time using explicitly step-free edges. Stairs, escalators, and edges with unknown accessibility are excluded. All 99 BOM edges currently have unknown step-free status, so nontrivial BOM step-free routes are unavailable. |
| `shortest_distance` | Recognized, but distance-based optimization is deferred. The API returns `DISTANCE_UNAVAILABLE`. |

The distance total is available only when all traversed edges have distance values. A total using any estimated segment is labeled estimated. BOM has no edge distances. Its single modeled floor has no inter-floor routes. The step-free result describes the graph and does not certify accessibility.

The simulation defaults to `landside_only` and `unscreened`. Eligible departures can plan a route through a directed checkpoint. An explicitly screened start requires eligibility and a screened starting node. Eligibility and screening inputs do not establish actual airport clearance. The production graph has no screened-to-landside exit transition.

| HTTP status | Error codes |
| --- | --- |
| 403 | `SCREENED_ACCESS_REQUIRED` |
| 404 | `AIRPORT_NOT_FOUND`, `NODE_NOT_FOUND` |
| 409 | `NO_ROUTE`, `NO_ROUTE_FOR_PREFERENCE`, `DISTANCE_UNAVAILABLE` |
| 422 | `INVALID_REQUEST`, `INVALID_SCREENING_STATE` |
| 503 | `ROUTING_UNAVAILABLE` |

Errors contain an `error` object with a `code`, `message`, and an optional `field`. A restricted node, an unknown node, and a node from another airport produce the same `NODE_NOT_FOUND` response.

## Database initialization and recovery

FastAPI creates missing tables in `backend/aeroguide.sqlite3` on startup and loads eligible missing records from the bundled datasets. All seed inserts use one transaction. A conflict rolls back that seed attempt. Restarts preserve compatible records and feedback. Insert-only seeding does not apply later edits to existing rows automatically.

The database supports multiple airports, terminals, and floors. To add an airport later, place its `dataset.json` in a separate directory under `backend/app/data/airports/`. Keep one airport per bundle, reuse existing category IDs and prefix airport-specific IDs. Include source and review information at the level each source supports. Verify new bundles with an isolated factory instance first. The normal startup remains scoped to Mumbai during Delhi review. Fictional test data belongs in `backend/tests/fixtures/`.

Free Render hosting uses temporary local storage. If the SQLite file is lost at restart, redeploy, or spin-down, AeroGuide can recreate the bundled catalog offline. User accounts, sessions, feedback and database-only edits cannot be recovered automatically after file loss. Address account persistence before public deployment. [Render free hosting storage limits](https://render.com/docs/free#local-files-lost-on-redeploy)

Run the database, authentication, API, graph and routing tests from the project root.

```powershell
Set-Location backend
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
```

From `frontend`, run `node --test 'tests/*.test.js'` to include facility details, photo and SVG alignment tests for both airports. From the repository root, the Chrome smoke script accepts `node frontend/tests/browser-smoke.mjs http://127.0.0.1:9229 --delhi` with a disposable Chrome profile, the isolated review servers above and the matching `VITE_API_BASE_URL` in the smoke process. Set `AEROGUIDE_SMOKE_SCREENSHOTS` to an existing output directory to capture evidence. The standard smoke mode also requires the fictional fixture dataset and `VITE_AEROGUIDE_MAP_FIXTURES=1` in its Vite process. Use synthetic credentials for automated verification. Mobile verification uses Chrome emulation.

## Folder structure

| Path | Contents |
| --- | --- |
| `frontend/src/` | Account pages, Home, application shell, guest navigation, Leaflet map, and API and location services |
| `frontend/tests/` | Account and navigation unit tests and the Chrome smoke test |
| `frontend/index.html`, `frontend/vite.config.js`, `frontend/package.json`, `frontend/package-lock.json` | HTML entry point, tool configuration and frontend dependency versions |
| `backend/app/` | FastAPI entry point and SQLAlchemy database connection |
| `backend/app/models/`, `backend/app/services/`, `backend/app/routers/` | Database models, startup seeding, airport and route APIs, and authentication |
| `backend/app/data/airports/bom/` | Bundled Mumbai demonstration records |
| `backend/app/data/airports/del/` | Bundled Delhi departures demonstration records |
| `backend/tests/` | Database, API, reachability, and security tests with isolated fixtures |
| `backend/.venv/` | Local Python virtual environment |
| `requirements.txt` | Python dependency list |
| `.gitignore` | Generated files and local settings excluded from Git |
| `AGENTS.md`, `ARCHITECTURE.md`, `PROGRESS.md` | Development rules, system design and roadmap |
