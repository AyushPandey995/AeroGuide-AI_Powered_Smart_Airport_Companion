# AeroGuide Development Guidelines

## Project scope

AeroGuide is a final-year Computer Engineering project for step-by-step airport navigation and passenger assistance, including airport-specific emergency information. The approved 10-chunk roadmap is in PROGRESS.md. Chunk 1 covers the project foundation. Baggage tracking and plane spotting are future scope and require explicit approval.

## Approved stack

| Layer | Technology |
| --- | --- |
| Frontend | React with Vite |
| Styling | Tailwind CSS |
| Indoor map | Leaflet with CRS.Simple and SVG rendering, bundled locally |
| Backend | Python with FastAPI, served by Uvicorn |
| Database | SQLite with SQLAlchemy ORM |
| Version control | Git |

## Permanent rules

- Build the frontend desktop-first for a Windows laptop and Chrome on localhost, with responsive mobile layouts. Keep manual navigation independent of GPS and external services.
- Laptop functionality is mandatory. Mobile responsiveness is secondary. Keep the AeroGuide concept and workflows consistent as the provisional design, colours, layout and branding evolve with teammate feedback. Plan the visual redesign and polish in Chunk 10 before final testing and deployment.
- Organize frontend UI in `frontend/src/components/` and `frontend/src/pages/`, and API and location helpers in `frontend/src/services/`. Keep map components and coordinate utilities together under `frontend/src/components/map/`.
- Chunk 4 Phase B Run 1 established the guest navigation workspace. The explicit instruction "start login" authorized Run 2. Keep airport navigation fully available to guests and keep account authentication independent of simulated airport screening.
- Keep session tokens in HttpOnly cookies and store only their hashes in SQLite. Allow insecure cookies only with the explicit local HTTP option on loopback. Use temporary databases and synthetic credentials for authentication verification.
- Read AGENTS.md and PROGRESS.md before starting each future development phase. Preserve existing rules and progress history.
- Work on one approved task at a time. Obtain explicit instructions before moving to the next chunk and approval before making major architecture changes.
- Use modular code and meaningful names. Keep browser rendering, API routes and database access separate. Reuse working implementations and avoid duplicate files, configurations and unnecessary dependencies.
- Keep presentation components, application state, API services and backend business logic separate so future visual changes can preserve the tested workflows.
- Test each implemented feature before marking it complete. Include tests for routing, ticket parsing and API functionality when working on those areas. Update PROGRESS.md after each task with verification, blockers, expenditure and the basis for any revised estimate.
- Document important decisions and dependencies in beginner-friendly language. Provide exact commands for setup, verification and troubleshooting.
- Confirm unclear requirements. Clearly label sample airport data and never fabricate real airport information. Use verified sources for real airport layouts, emergency contacts and flight information.
- Keep additional spending at ₹0. Use free and open-source dependencies and maintain compatibility with free deployment options. Do not use paid services, mandatory payment details or paid trials.
- Never commit secrets or `.env` files. Keep secrets out of code and logs. Do not permanently store boarding passes or log passenger details.
- Get approval before destructive or system-wide changes. GitHub repository creation is deferred. Keep Chunk 1 Git work local and leave deployment for Chunk 10.
