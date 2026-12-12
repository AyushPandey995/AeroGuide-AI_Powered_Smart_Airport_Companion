from pathlib import Path

from sqlalchemy import URL, create_engine, text

DATABASE_PATH = Path(__file__).resolve().parents[1] / "aeroguide.sqlite3"
engine = create_engine(URL.create("sqlite", database=str(DATABASE_PATH)))


def check_database_connection() -> None:
    with engine.connect() as connection:
        connection.execute(text("SELECT 1")).scalar_one()
