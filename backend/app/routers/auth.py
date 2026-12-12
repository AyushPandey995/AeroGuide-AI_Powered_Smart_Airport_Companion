import re
from typing import Annotated
from uuid import uuid4

from fastapi import APIRouter, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.routing import APIRoute
from pydantic import BaseModel, ConfigDict, StringConstraints, field_validator
from sqlalchemy import select
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.exc import SQLAlchemyError
from starlette.exceptions import HTTPException

from ..models import User
from ..services.auth import (
    COOKIE_NAME, CSRF_HEADER, DUMMY_HASH, FRONTEND_ORIGINS, PASSWORD_MAX, PASSWORD_MIN, SESSION_SECONDS,
    AuthBusy, create_session, find_session, hash_password, revoke_session, utc_seconds, verify_password,
)
from .airport_data import DatabaseSession

MAX_AUTH_BODY_BYTES = 8192
LOOPBACK_ADDRESSES = {"127.0.0.1", "::1"}
EMAIL = re.compile(
    r"[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*"
    r"@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?",
    re.ASCII,
)
ERRORS = {
    "INVALID_INPUT": (422, "Check the email, name and password requirements and try again."),
    "INVALID_CREDENTIALS": (401, "Email or password is incorrect."),
    "SESSION_REQUIRED": (401, "Sign in to access your account."),
    "REGISTRATION_CONFLICT": (409, "Could not create this account. Try signing in or use a different email."),
    "UNTRUSTED_REQUEST": (403, "This sign-in request could not be verified. Open AeroGuide and try again."),
    "RATE_LIMITED": (429, "Too many authentication requests. Try again in a minute."),
    "AUTH_UNAVAILABLE": (503, "Account services are temporarily unavailable. Try again."),
}


def auth_error(code: str, field: str | None = None):
    status, message = ERRORS[code]
    detail = {"code": code, "message": message}
    if field:
        detail["field"] = field
    headers = {"Retry-After": "60"} if status == 429 else {}
    return JSONResponse(status_code=status, content={"error": detail}, headers=headers)


class Credentials(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    email: Annotated[str, StringConstraints(max_length=320)]
    password: Annotated[str, StringConstraints(min_length=1, max_length=PASSWORD_MAX)]

    @field_validator("email")
    @classmethod
    def normalized_email(cls, value: str) -> str:
        value = value.strip().lower()
        if len(value) > 254 or len(value.partition("@")[0]) > 64 or not EMAIL.fullmatch(value):
            raise ValueError("Invalid email")
        return value


class Registration(Credentials):
    full_name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
    password: Annotated[str, StringConstraints(min_length=PASSWORD_MIN, max_length=PASSWORD_MAX)]


class Account(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    full_name: str
    email: str


class AuthState(BaseModel):
    user: Account
    expires_at: int


class AuthRoute(APIRoute):
    def get_route_handler(self):
        handler = super().get_route_handler()

        async def handle(request: Request):
            response = await guarded(request)
            response.headers["Cache-Control"] = "no-store"
            return response

        async def guarded(request: Request):
            if request.query_params:
                return auth_error("INVALID_INPUT")
            if request.method == "POST":
                origins = request.headers.getlist("origin")
                if (len(origins) != 1 or origins[0] not in FRONTEND_ORIGINS
                        or request.headers.getlist(CSRF_HEADER) != ["1"]):
                    return auth_error("UNTRUSTED_REQUEST")
                operation = request.url.path.rsplit("/", 1)[-1]
                if operation in ("register", "login"):
                    lengths = request.headers.getlist("content-length")
                    size = lengths[0] if len(lengths) == 1 else ""
                    media = request.headers.get("content-type", "").split(";", 1)[0].strip().lower()
                    if (request.headers.get("transfer-encoding") is not None
                            or not re.fullmatch(r"[0-9]{1,5}", size)
                            or not 0 < int(size) <= MAX_AUTH_BODY_BYTES or media != "application/json"):
                        return auth_error("INVALID_INPUT")
                    ip = request.client.host if request.client else "unknown"
                    if not request.app.state.auth_limiter.allow(ip, operation):
                        return auth_error("RATE_LIMITED")
            try:
                return await handler(request)
            except RequestValidationError as error:
                location = error.errors()[0]["loc"]
                field = location[1] if len(location) == 2 and location[1] in {"email", "full_name", "password"} else None
                return auth_error("INVALID_INPUT", field)
            except HTTPException as error:
                if error.status_code in (400, 422):
                    return auth_error("INVALID_INPUT")
                raise
            except AuthBusy:
                return auth_error("RATE_LIMITED")
            except (SQLAlchemyError, ValueError, MemoryError):
                return auth_error("AUTH_UNAVAILABLE")

        return handle


router = APIRouter(prefix="/api/auth", tags=["Authentication"], route_class=AuthRoute)


def cookie_is_secure(request: Request) -> bool:
    # Host comes from the request. The transport addresses must also be loopback.
    server = request.scope.get("server")
    client = request.client
    return not (request.app.state.allow_insecure_auth_cookie and request.url.scheme == "http"
                and request.url.hostname in LOOPBACK_ADDRESSES | {"localhost"}
                and server and server[0] in LOOPBACK_ADDRESSES
                and client and client.host in LOOPBACK_ADDRESSES)


def begin_session(request: Request, response: Response, session: DatabaseSession, user: User) -> AuthState:
    record, token = create_session(session, user, request.cookies.get(COOKIE_NAME))
    result = AuthState(user=Account.model_validate(user), expires_at=record.expires_at)
    session.commit()
    response.set_cookie(COOKIE_NAME, token, max_age=SESSION_SECONDS, secure=cookie_is_secure(request),
                        httponly=True, samesite="lax", path="/")
    return result


@router.post("/register", response_model=AuthState, status_code=201)
def register(payload: Registration, request: Request, response: Response, session: DatabaseSession):
    now = utc_seconds()
    # Atomic uniqueness handling also covers concurrent registrations.
    user = session.scalar(insert(User).values(
        id=str(uuid4()), full_name=payload.full_name, email=payload.email,
        password_hash=hash_password(payload.password), created_at=now, updated_at=now,
    ).on_conflict_do_nothing(index_elements=[User.email]).returning(User))
    if user is None:
        return auth_error("REGISTRATION_CONFLICT")
    return begin_session(request, response, session, user)


@router.post("/login", response_model=AuthState)
def login(payload: Credentials, request: Request, response: Response, session: DatabaseSession):
    user = session.scalar(select(User).where(User.email == payload.email))
    verified = verify_password(payload.password, user.password_hash if user else DUMMY_HASH)
    if not user or not verified:
        return auth_error("INVALID_CREDENTIALS")
    return begin_session(request, response, session, user)


@router.get("/me", response_model=AuthState)
def me(request: Request, session: DatabaseSession):
    record = find_session(session, request.cookies.get(COOKIE_NAME))
    if record is None:
        return auth_error("SESSION_REQUIRED")
    user = session.get(User, record.user_id)
    if user is None:
        return auth_error("SESSION_REQUIRED")
    return AuthState(user=Account.model_validate(user), expires_at=record.expires_at)


@router.post("/logout", status_code=204, response_class=Response)
def logout(request: Request, response: Response, session: DatabaseSession):
    revoke_session(session, request.cookies.get(COOKIE_NAME), utc_seconds())
    session.commit()
    response.delete_cookie(COOKIE_NAME, secure=cookie_is_secure(request), httponly=True, samesite="lax", path="/")
