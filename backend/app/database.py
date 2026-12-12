from pathlib import Path

from sqlalchemy import URL, Engine, create_engine, event, text

DATABASE_PATH = Path(__file__).resolve().parents[1] / "aeroguide.sqlite3"


def create_database_engine(path: Path) -> Engine:
    database_engine = create_engine(URL.create("sqlite", database=str(path)))

    @event.listens_for(database_engine, "connect")
    def enable_foreign_keys(connection, _record):
        connection.execute("PRAGMA foreign_keys = ON")

    return database_engine


engine = create_database_engine(DATABASE_PATH)


def check_database_connection(database_engine: Engine = engine) -> None:
    with database_engine.connect() as connection:
        connection.execute(text("SELECT 1")).scalar_one()
