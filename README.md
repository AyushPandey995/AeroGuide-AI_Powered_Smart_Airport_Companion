# AeroGuide

AeroGuide is a final-year Computer Engineering project for airport navigation and passenger assistance. The landing page checks its connection to the API. The backend now serves a SQLite airport catalog and navigation graph for the Mumbai Terminal 2 demonstration.

The backend can calculate routes and generate instructions for the demonstration graph. Interactive maps, a route-selection interface, and other passenger features are planned for later chunks. See [PROGRESS.md](PROGRESS.md) for the approved 10-chunk roadmap and verification results.

## Stack and prerequisites

- React displays the page. Vite runs the frontend development server and builds the finished files.
- Tailwind CSS supplies styling utilities.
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
Set-Location backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

In a second terminal opened at the AeroGuide root, start the frontend.

```powershell
$env:Path = 'C:\Program Files\nodejs;' + $env:Path
Set-Location frontend
npm.cmd run dev
```

- [Landing page](http://127.0.0.1:5173/) should display **AeroGuide** and **API connected** when the backend responds.
- [Health check](http://127.0.0.1:8000/api/health) should return HTTP 200 with `{"status":"ok","database":"connected"}`.
- [Interactive API documentation](http://127.0.0.1:8000/docs) is available while the backend runs.

From `frontend`, run `npm.cmd run build` to create the production files under `dist/`. Stop the development server before running `npm.cmd run preview`, which uses the same local port.

## Demonstration dataset

**BOM Terminal 2 — academic demonstration, illustrative and not to scale.**

The Mumbai demonstration covers Terminal 2, Level 4 only. The dataset contains one floor and has no inter-floor navigation routes. The elevator, escalator, and stair landings are modeled as points on that floor.

The airport identity and Level 4 reference come from official airport information. The original schematic, routes, and facility positions are illustrative and not to scale. Walking distances are unverified, and travel times are illustrative estimates. Follow airport signage and staff instructions when travelling. [CSMIA airport site](https://csmia-mumbai.adaniairports.com/en/) · [Level 4 reference](https://csmia-mumbai.adaniairports.com/en/airport-facilities/information-desk)

The map uses relative schematic coordinates. Reliable indoor GPS calibration is unavailable for this demonstration, and the bundle leaves geographic coordinates and calibration empty.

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

The database supports multiple airports, terminals, and floors. To add an airport later, place its `dataset.json` in a separate directory under `backend/app/data/airports/`. Use the BOM bundle as a format reference. Keep one airport per bundle, reuse existing category IDs for shared categories, and choose new globally unique IDs prefixed with the airport ID for airport-specific rows. Include source and review information at the level each source supports. Restart the backend and run the tests. Fictional test data belongs in `backend/tests/fixtures/`.

Free Render hosting uses temporary local storage. If the SQLite file is lost at restart, redeploy, or spin-down, AeroGuide can recreate the bundled catalog offline. Feedback and database-only edits cannot be recovered automatically after file loss. [Render free hosting storage limits](https://render.com/docs/free#local-files-lost-on-redeploy)

Run the database, API, graph, and routing tests from the project root:

```powershell
Set-Location backend
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
```

## Folder structure

| Path | Contents |
| --- | --- |
| `frontend/src/` | React landing page, entry point and Tailwind stylesheet |
| `frontend/index.html`, `frontend/vite.config.js`, `frontend/package.json`, `frontend/package-lock.json` | HTML entry point, tool configuration and frontend dependency versions |
| `backend/app/` | FastAPI entry point and SQLAlchemy database connection |
| `backend/app/models/`, `backend/app/services/`, `backend/app/routers/` | Database models, startup seed service, and read-only airport endpoints |
| `backend/app/data/airports/bom/` | Bundled Mumbai demonstration records |
| `backend/tests/` | Database, API, reachability, and security tests with isolated fixtures |
| `backend/.venv/` | Local Python virtual environment |
| `requirements.txt` | Python dependency list |
| `.gitignore` | Generated files and local settings excluded from Git |
| `AGENTS.md`, `ARCHITECTURE.md`, `PROGRESS.md` | Development rules, system design and roadmap |
