from dataclasses import dataclass
from typing import Literal

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Airport, Facility, FacilityCategory, Floor, NavigationNode, Terminal
from .route_access import PassengerSimulation
from .routing import (
    Predecessors, Preference, Route, RouteError, State, reconstruct_route, settled_states, validate_start,
)
from .routing_graph import AirportNotFound, load_airport_graph

Outcome = Literal["ok", "no_matching_facilities", "no_reachable_facilities"]


@dataclass(frozen=True)
class SearchPage:
    outcome: Outcome
    total_reachable: int
    entries: list[tuple[Facility, str, str, Route]]
    start_route: Route


def airport_categories(session: Session, airport_id: str):
    if session.get(Airport, airport_id) is None:
        raise AirportNotFound
    return session.execute(
        select(FacilityCategory.id, FacilityCategory.name).select_from(Facility)
        .join(NavigationNode).join(FacilityCategory, Facility.category_id == FacilityCategory.id)
        .where(NavigationNode.airport_id == airport_id, NavigationNode.access_zone != "restricted")
        .distinct().order_by(FacilityCategory.name, FacilityCategory.id)
    ).all()


def candidate_facilities(session: Session, airport_id: str, category_ids: list[str],
                         terminal_id: str | None, floor_id: str | None):
    if terminal_id is not None:
        terminal = session.get(Terminal, terminal_id)
        if terminal is None or terminal.airport_id != airport_id:
            raise RouteError("DESTINATION_SCOPE_NOT_FOUND", "destination_scope.terminal_id")
    if floor_id is not None:
        floor = session.get(Floor, floor_id)
        if floor is None or floor.terminal_id != terminal_id or floor.airport_id != airport_id:
            raise RouteError("DESTINATION_SCOPE_NOT_FOUND", "destination_scope.floor_id")

    known = set(session.scalars(select(FacilityCategory.id).where(FacilityCategory.id.in_(category_ids))))
    if known != set(category_ids):
        raise RouteError("INVALID_FACILITY_CATEGORY", "category_ids")

    query = (
        select(Facility, FacilityCategory.name, Terminal.name).select_from(Facility)
        .join(NavigationNode).join(FacilityCategory, Facility.category_id == FacilityCategory.id)
        .join(Floor, (Floor.id == NavigationNode.floor_id) & (Floor.airport_id == NavigationNode.airport_id))
        .join(Terminal, (Terminal.id == Floor.terminal_id) & (Terminal.airport_id == Floor.airport_id))
        .where(NavigationNode.airport_id == airport_id, NavigationNode.access_zone != "restricted",
               Facility.category_id.in_(category_ids))
    )
    if terminal_id is not None:
        query = query.where(Terminal.id == terminal_id)
    if floor_id is not None:
        query = query.where(Floor.id == floor_id)
    return session.execute(query).all()


def search_facilities(session: Session, airport_id: str, start_node_id: str, category_ids: list[str],
                      preference: Preference, simulation: PassengerSimulation, *, terminal_id: str | None,
                      floor_id: str | None, limit: int, offset: int) -> SearchPage:
    graph = load_airport_graph(session, airport_id)
    initial = validate_start(graph, start_node_id, simulation)
    candidates = candidate_facilities(session, airport_id, category_ids, terminal_id, floor_id)
    if preference == "shortest_distance":
        raise RouteError("DISTANCE_UNAVAILABLE", "preference")

    start_route = reconstruct_route(graph, initial, {}, 0)
    if not candidates:
        return SearchPage("no_matching_facilities", 0, [], start_route)

    pending = {facility.node_id for facility, _, _ in candidates}
    predecessors: Predecessors = {}
    settled: dict[str, tuple[State, int]] = {}
    for state, cost in settled_states(graph, initial, preference, simulation, predecessors):
        if state[0] in pending:
            settled[state[0]] = (state, cost)
            pending.remove(state[0])
            if not pending:
                break

    if not settled:
        # Distinguish an unavailable preference from an inaccessible destination.
        if preference == "step_free" and any(
            state[0] in pending for state, _ in settled_states(graph, initial, "fastest", simulation, {})
        ):
            raise RouteError("NO_ROUTE_FOR_PREFERENCE", "preference")
        return SearchPage("no_reachable_facilities", 0, [], start_route)

    ranked = sorted(
        (row for row in candidates if row[0].node_id in settled),
        key=lambda row: (settled[row[0].node_id][1], row[0].name.casefold(), row[0].id),
    )
    routes_by_node: dict[str, Route] = {}
    entries = []
    for facility, category_name, terminal_name in ranked[offset:offset + limit]:
        if facility.node_id not in routes_by_node:
            state, cost = settled[facility.node_id]
            routes_by_node[facility.node_id] = reconstruct_route(graph, state, predecessors, cost)
        entries.append((facility, category_name, terminal_name, routes_by_node[facility.node_id]))
    return SearchPage("ok", len(ranked), entries, start_route)
