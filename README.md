# AeroGuide

AeroGuide is a final-year Computer Engineering project for airport navigation and passenger assistance. The Chunk 1 foundation includes a styled landing page that checks whether the local API and SQLite connection can respond.

The database schema, sample airport data, routing, maps and passenger features are planned for later chunks. See [PROGRESS.md](PROGRESS.md) for the approved 10-chunk roadmap and verification results.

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

## Folder structure

| Path | Contents |
| --- | --- |
| `frontend/src/` | React landing page, entry point and Tailwind stylesheet |
| `frontend/index.html`, `frontend/vite.config.js`, `frontend/package.json`, `frontend/package-lock.json` | HTML entry point, tool configuration and frontend dependency versions |
| `backend/app/` | FastAPI entry point and SQLAlchemy database connection |
| `backend/.venv/` | Local Python virtual environment |
| `requirements.txt` | Python dependency list |
| `.gitignore` | Generated files and local settings excluded from Git |
| `AGENTS.md`, `ARCHITECTURE.md`, `PROGRESS.md` | Development rules, system design and roadmap |
