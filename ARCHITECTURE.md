# AeroGuide Architecture

## Implemented in Chunk 1

| Component | Responsibility |
| --- | --- |
| Browser frontend | Displays the AeroGuide landing page. Requests the backend health endpoint and shows the connection status. |
| FastAPI backend | Serves `GET /api/health` and checks the database. Returns HTTP 200 when SQLite responds and HTTP 503 if SQLAlchemy reports a database error. |
| SQLAlchemy and SQLite | Opens a connection to `backend/aeroguide.sqlite3` and runs `SELECT 1`. SQLite creates the file on first connection. The query requires no application tables. |

Vite serves the development page on port 5173 and FastAPI listens on port 8000. Browsers treat different ports as different origins. FastAPI's CORS settings allow read requests from the two local frontend origins, `http://localhost:5173` and `http://127.0.0.1:5173`. The frontend calls the API directly, so a working connection also verifies the browser can use the CORS response.

The database path is calculated from the backend source location, so it does not depend on the terminal's working directory. A single local SQLite file keeps setup lightweight. The file and generated build outputs are excluded from Git.

## Implemented in Chunk 2

The ten SQLAlchemy tables store airports, terminals, floors, navigation nodes, navigation edges, facility categories, facilities, emergency contacts, airport procedures, and feedback reports. The schema supports multiple airports, terminals, and floors. A facility inherits its airport and floor from its node. Composite foreign keys compare the airport and record ID together for floors, nodes, and edge endpoints. SQLite foreign key enforcement is enabled on each application connection.

One edge represents one direction. The graph supports walking, stairs, elevators, escalators, and checkpoint transitions. An edge stores estimated seconds and can carry a separately labeled distance. A floor's normalized coordinates refer to its own schematic. Step-free status, access zones, and verification information are available to later routing and map phases.

The seed service checks relationships that span several rows. A walk stays on one floor and in one zone. Floor changes stay within a terminal and zone. A landside-to-screened transition starts at a checkpoint facility and crosses through a directed checkpoint edge. Public API results omit restricted locations and their connections. These are rules for the academic graph. Actual passenger eligibility and screening are outside the application in this phase.

FastAPI creates missing tables at startup, then reads each airport's separate dataset bundle. Additional airports can be added as separate bundles. Startup inserts missing IDs in one transaction and checks that existing rows retain compatible identity and ownership. Insert-only seeding leaves existing values in place when bundled data changes. The SQLite file can be rebuilt from the bundled data after loss. Feedback and database-only changes cannot be recovered automatically.

The Mumbai demonstration covers one floor, Terminal 2 Level 4. It includes elevator, escalator, and stair landings and has no inter-floor navigation routes. The original normalized schematic and facility positions are illustrative and not to scale. Walking distances are unverified, travel times are illustrative estimates, and reliable indoor GPS calibration is unavailable for this demonstration. A second fictional airport is used only in isolated tests. See [README.md](README.md) for the bundle layout and API paths.

## Planned work

Chunk 3 adds Dijkstra routing and tests. Chunks 4–9 cover airport selection, indoor maps, directions, facilities, assistance, ticket scanning, flight information and the chatbot. Chunk 10 covers the PWA, final testing and deployment. See [PROGRESS.md](PROGRESS.md) for the approved roadmap and current status.
