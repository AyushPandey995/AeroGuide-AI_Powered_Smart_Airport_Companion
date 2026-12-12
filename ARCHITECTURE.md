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

The frontend opens the guest navigation workspace directly. On desktop it places the planner, indoor map, and directions side by side. Mobile stacks them and offers an opt-in Explore Map mode for touch gestures. Authentication is independent of route planning and is deferred until the explicit instruction "start login".

React owns the catalog selections, route draft, and selected instruction. The API service uses the existing localhost endpoints. Abort controllers and route request identity checks keep superseded responses from replacing the current view. A change of airport or terminal clears incompatible route inputs. Viewing another floor within an itinerary retains the route. The backend remains authoritative for route calculation and academic screening rules.

Leaflet renders the graph as local SVG vector layers using CRS.Simple. The shared normalized-coordinate transform is `[600 × (1 − y), 1000 × x]` on a 1000 × 600 illustrative plane. Separate SVG layers show the graph, route, and selected instruction. A cross-floor edge is represented by a landing on each relevant floor. The map observes container size changes and removes its instance and listeners on unmount.

The route panel uses the response’s inclusive edge ranges and node indexes to synchronize manual step selection with the map. The current BOM graph has one floor, no measured distances, and unknown edge accessibility. The location adapter checks for calibration and a verified resolver before using browser geolocation. BOM falls back to manual selection before a permission prompt.

## Planned work

Chunk 4 Run 2 covers account authentication and its verification. Chunks 5–9 cover facilities, assistance, ticket scanning, flight information and the chatbot. Chunk 10 covers the PWA, final testing and deployment. See [PROGRESS.md](PROGRESS.md) for the approved roadmap and current status.
