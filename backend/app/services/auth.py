import re
import secrets
from hashlib import scrypt, sha256
from threading import BoundedSemaphore, Lock
from time import monotonic, time
from uuid import uuid4

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from ..models import AuthSession, User

PASSWORD_MIN = 15
PASSWORD_MAX = 256
SESSION_SECONDS = 8 * 60 * 60
COOKIE_NAME = "aeroguide_session"
CSRF_HEADER = "X-AeroGuide-Request"
FRONTEND_ORIGINS = ("http://localhost:5173", "http://127.0.0.1:5173")
TOKEN_PATTERN = re.compile(r"[A-Za-z0-9_-]{43}")
HASH_VERSION = "scrypt-v1"
# Two simultaneous 128 MiB derivations at most, regardless of IP or endpoint.
HASH_SLOTS = BoundedSemaphore(2)
DUMMY_HASH = f"{HASH_VERSION}${'0' * 32}${'0' * 64}"


class AuthBusy(Exception):
    pass


def utc_seconds() -> int:
    return int(time())


def derive_password(password: str, salt: bytes) -> bytes:
    if not HASH_SLOTS.acquire(blocking=False):
        raise AuthBusy
    try:
        return scrypt(password.encode("utf-8"), salt=salt, n=2**17, r=8, p=1, dklen=32, maxmem=160 * 1024**2)
    finally:
        HASH_SLOTS.release()


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    return f"{HASH_VERSION}${salt.hex()}${derive_password(password, salt).hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    parts = stored_hash.split("$")
    valid_format = (len(parts) == 3 and parts[0] == HASH_VERSION
                    and re.fullmatch(r"[0-9a-f]{32}", parts[1]) is not None
                    and re.fullmatch(r"[0-9a-f]{64}", parts[2]) is not None)
    _, salt, expected = parts if valid_format else DUMMY_HASH.split("$")
    matches = secrets.compare_digest(derive_password(password, bytes.fromhex(salt)), bytes.fromhex(expected))
    return valid_format and matches


def token_digest(token: str) -> str:
    return sha256(token.encode("ascii")).hexdigest()


def find_session(session: Session, token: str | None) -> AuthSession | None:
    if token is None or not TOKEN_PATTERN.fullmatch(token):
        return None
    return session.scalar(select(AuthSession).where(
        AuthSession.token_hash == token_digest(token),
        AuthSession.revoked_at.is_(None),
        AuthSession.expires_at > utc_seconds(),
    ))


def revoke_session(session: Session, token: str | None, now: int) -> None:
    if token and TOKEN_PATTERN.fullmatch(token):
        session.execute(update(AuthSession).where(
            AuthSession.token_hash == token_digest(token),
            AuthSession.revoked_at.is_(None),
            AuthSession.expires_at > now,
        ).values(revoked_at=now))


def create_session(session: Session, user: User, previous_token: str | None) -> tuple[AuthSession, str]:
    now = utc_seconds()
    revoke_session(session, previous_token, now)
    token = secrets.token_urlsafe(32)
    record = AuthSession(id=str(uuid4()), user_id=user.id, token_hash=token_digest(token),
                         created_at=now, expires_at=now + SESSION_SECONDS)
    session.add(record)
    return record, token


class AuthRateLimiter:
    """Bounded process-local fixed windows, keyed by peer IP and operation."""

    def __init__(self):
        self.lock = Lock()
        self.windows = {}

    def allow(self, ip: str, operation: str) -> bool:
        limits = {"login": 20, "register": 8}
        with self.lock:
            now = monotonic()
            key = (ip, operation)
            if key not in self.windows and len(self.windows) >= 2048:
                self.windows = {key: value for key, value in self.windows.items() if value[0] > now}
                if len(self.windows) >= 2048:
                    return False
            deadline, count = self.windows.get(key, (now + 60, 0))
            if deadline <= now:
                deadline, count = now + 60, 0
            if count >= limits[operation]:
                return False
            self.windows[key] = (deadline, count + 1)
            return True
