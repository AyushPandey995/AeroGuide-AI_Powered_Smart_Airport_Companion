# AeroGuide Architecture

## Implemented in Chunk 1

| Component | Responsibility |
| --- | --- |
| Browser frontend | Displays the AeroGuide landing page. Requests the backend health endpoint and shows the connection status. |
| FastAPI backend | Serves `GET /api/health` and checks the database. Returns HTTP 200 when SQLite responds and HTTP 503 if SQLAlchemy reports a database error. |
| SQLAlchemy and SQLite | Opens a connection to `backend/aeroguide.sqlite3` and runs `SELECT 1`. SQLite creates the file on first connection. The query requires no application tables. |

Vite serves the development page on port 5173 and FastAPI listens on port 8000. Browsers treat different ports as different origins. FastAPI's CORS settings allow read requests from the two local frontend origins, `http://localhost:5173` and `http://127.0.0.1:5173`. The frontend calls the API directly, so a working connection also verifies the browser can use the CORS response.

The database path is calculated from the backend source location, so it does not depend on the terminal's working directory. A single local SQLite file keeps setup lightweight. The file and generated build outputs are excluded from Git.

## Planned work

Chunk 2 adds SQLAlchemy models and labeled sample airport data. Chunk 3 adds Dijkstra routing and tests. Chunks 4–9 cover airport selection, indoor maps, directions, facilities, assistance, ticket scanning, flight information and the chatbot. Chunk 10 covers the PWA, final testing and deployment. See [PROGRESS.md](PROGRESS.md) for the approved roadmap and current status.
