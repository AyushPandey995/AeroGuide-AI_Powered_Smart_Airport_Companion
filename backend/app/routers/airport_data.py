from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import or_, select
from sqlalchemy.orm import Session, aliased

from ..models import Airport, Facility, FacilityCategory, Floor, NavigationEdge, NavigationNode, Terminal

router = APIRouter(prefix="/api/airports", tags=["Airport data"])
TERMINALS_PATH = "/{airport_id}/terminals"
FLOORS_PATH = TERMINALS_PATH + "/{terminal_id}/floors"
FLOOR_PATH = FLOORS_PATH + "/{floor_id}"


def database_session(request: Request):
    with Session(request.app.state.database_engine) as session:
        yield session


DatabaseSession = Annotated[Session, Depends(database_session)]


def require_airport(airport_id: str, session: DatabaseSession) -> Airport:
    airport = session.get(Airport, airport_id)
    if airport is None:
        raise HTTPException(status_code=404, detail="Airport not found")
    return airport


def require_terminal(terminal_id: str, airport: Annotated[Airport, Depends(require_airport)],
                     session: DatabaseSession) -> Terminal:
    terminal = session.get(Terminal, terminal_id)
    if terminal is None or terminal.airport_id != airport.id:
        raise HTTPException(status_code=404, detail="Terminal not found in this airport")
    return terminal


def require_floor(floor_id: str, terminal: Annotated[Terminal, Depends(require_terminal)],
                  session: DatabaseSession) -> Floor:
    floor = session.get(Floor, floor_id)
    if floor is None or floor.terminal_id != terminal.id:
        raise HTTPException(status_code=404, detail="Floor not found in this terminal")
    return floor


AirportScope = Annotated[Airport, Depends(require_airport)]
TerminalScope = Annotated[Terminal, Depends(require_terminal)]
FloorScope = Annotated[Floor, Depends(require_floor)]


def records(session, statement):
    return [dict(row) for row in session.execute(statement).mappings()]


@router.get("")
def list_airports(session: DatabaseSession):
    return records(session, select(*Airport.__table__.columns).order_by(Airport.id))


@router.get(TERMINALS_PATH)
def list_terminals(airport: AirportScope, session: DatabaseSession):
    return records(session, select(*Terminal.__table__.columns).where(Terminal.airport_id == airport.id)
                   .order_by(Terminal.code))


@router.get(FLOORS_PATH)
def list_floors(terminal: TerminalScope, session: DatabaseSession):
    return records(session, select(*Floor.__table__.columns).where(
        Floor.airport_id == terminal.airport_id, Floor.terminal_id == terminal.id
    ).order_by(Floor.level))


@router.get(FLOOR_PATH + "/navigation-nodes")
def list_navigation_nodes(floor: FloorScope, session: DatabaseSession):
    return records(session, select(*NavigationNode.__table__.columns).where(
        NavigationNode.airport_id == floor.airport_id, NavigationNode.floor_id == floor.id,
        NavigationNode.access_zone != "restricted",
    ).order_by(NavigationNode.id))


@router.get(FLOOR_PATH + "/navigation-edges")
def list_navigation_edges(floor: FloorScope, session: DatabaseSession):
    start = aliased(NavigationNode)
    end = aliased(NavigationNode)
    return records(session, select(
        *NavigationEdge.__table__.columns,
        start.floor_id.label("from_floor_id"), end.floor_id.label("to_floor_id"),
        start.access_zone.label("from_access_zone"), end.access_zone.label("to_access_zone"),
    ).select_from(NavigationEdge).join(
        start, (start.id == NavigationEdge.from_node_id) & (start.airport_id == NavigationEdge.airport_id),
    ).join(
        end, (end.id == NavigationEdge.to_node_id) & (end.airport_id == NavigationEdge.airport_id),
    ).where(
        NavigationEdge.airport_id == floor.airport_id, or_(start.floor_id == floor.id, end.floor_id == floor.id),
        start.access_zone != "restricted", end.access_zone != "restricted",
    ).order_by(NavigationEdge.id))


@router.get(FLOOR_PATH + "/facilities")
def list_facilities(floor: FloorScope, session: DatabaseSession):
    return records(session, select(
        *Facility.__table__.columns, FacilityCategory.name.label("category_name"),
        NavigationNode.access_zone, NavigationNode.airport_id, NavigationNode.floor_id,
    ).select_from(Facility).join(NavigationNode, Facility.node_id == NavigationNode.id)
        .join(FacilityCategory, Facility.category_id == FacilityCategory.id).where(
            NavigationNode.airport_id == floor.airport_id, NavigationNode.floor_id == floor.id,
            NavigationNode.access_zone != "restricted",
        ).order_by(Facility.name, Facility.id))
