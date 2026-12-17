from asyncio import to_thread
from contextlib import asynccontextmanager
from os import getenv
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import Engine
from sqlalchemy.exc import SQLAlchemyError

from .database import check_database_connection, engine
from .routers.airport_data import router as airport_data_router
from .routers.auth import router as auth_router
from .routers.facility_search import router as facility_search_router
from .routers.routes import router as routes_router
from .services.auth import CSRF_HEADER, FRONTEND_ORIGINS, AuthRateLimiter
from .services.initialize_database import DATASET_ROOT, initialize_database


def create_app(database_engine: Engine = engine, dataset_root: Path = DATASET_ROOT, *,
               allow_insecure_auth_cookie: bool = False) -> FastAPI:
    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        await to_thread(initialize_database, database_engine, dataset_root)
        yield

    application = FastAPI(title="AeroGuide API", lifespan=lifespan)
    application.state.database_engine = database_engine
    application.state.allow_insecure_auth_cookie = allow_insecure_auth_cookie
    application.state.auth_limiter = AuthRateLimiter()
    application.add_middleware(
        CORSMiddleware,
        allow_origins=FRONTEND_ORIGINS,
        allow_methods=["GET", "POST"],
        allow_headers=[CSRF_HEADER],
        allow_credentials=True,
    )
    application.include_router(airport_data_router)
    application.include_router(routes_router)
    application.include_router(facility_search_router)
    application.include_router(auth_router)
    application.add_api_route("/api/health", health_check, methods=["GET"])
    return application


def health_check(request: Request) -> dict[str, str]:
    try:
        check_database_connection(request.app.state.database_engine)
    except SQLAlchemyError as error:
        raise HTTPException(status_code=503, detail="Database unavailable") from error

    return {"status": "ok", "database": "connected"}


# Keep the normal local database on Mumbai during the isolated Delhi review.
app = create_app(dataset_root=DATASET_ROOT / "bom",
                 allow_insecure_auth_cookie=getenv("AEROGUIDE_LOCAL_HTTP_AUTH") == "1")
