from collections.abc import Iterator
from dataclasses import dataclass
from heapq import heappop, heappush
from math import fsum, inf
from typing import Literal

from .route_access import PassengerSimulation, ScreeningState, next_screening_state
from .routing_graph import AirportGraph, RouteEdge, RouteNode

Preference = Literal["fastest", "step_free", "shortest_distance"]
DistanceStatus = Literal["verified", "estimated", "unavailable", "not_applicable"]
State = tuple[str, ScreeningState]
Predecessors = dict[State, tuple[State, RouteEdge]]


class RouteError(Exception):
    def __init__(self, code: str, field: str | None = None):
        super().__init__(code)
        self.code = code
        self.field = field


@dataclass(frozen=True)
class Route:
    nodes: tuple[RouteNode, ...]
    edges: tuple[RouteEdge, ...]
    estimated_travel_time_seconds: int

    def distance(self) -> tuple[float | None, DistanceStatus]:
        if not self.edges:
            return 0, "not_applicable"
        distances = [edge.distance_m for edge in self.edges if edge.distance_m is not None]
        if len(distances) != len(self.edges):
            return None, "unavailable"
        try:
            metres = fsum(distances)
        except OverflowError:
            return None, "unavailable"
        return metres, "estimated" if any(edge.distance_status == "estimated" for edge in self.edges) else "verified"

    def step_free_status(self) -> Literal["yes", "no", "unknown", "not_applicable"]:
        statuses = {edge.step_free_status for edge in self.edges}
        if not statuses:
            return "not_applicable"
        if "no" in statuses:
            return "no"
        return "unknown" if "unknown" in statuses else "yes"


def calculate_route(
    graph: AirportGraph,
    start_node_id: str,
    destination_node_id: str,
    preference: Preference = "fastest",
    simulation: PassengerSimulation = PassengerSimulation(),
) -> Route:
    """Search the permitted state graph in O((V + E) log(E + 1)) time and O(V + E) space."""
    destination = graph.nodes_by_id.get(destination_node_id)
    if start_node_id not in graph.nodes_by_id:
        raise RouteError("NODE_NOT_FOUND", "start_node_id")
    if destination is None:
        raise RouteError("NODE_NOT_FOUND", "destination_node_id")
    initial = validate_start(graph, start_node_id, simulation)
    if destination.access_zone == "screened" and not simulation.eligible:
        raise RouteError("SCREENED_ACCESS_REQUIRED")
    if preference == "shortest_distance":
        raise RouteError("DISTANCE_UNAVAILABLE", "preference")

    predecessors: Predecessors = {}
    for state, cost in settled_states(graph, initial, preference, simulation, predecessors):
        if state[0] == destination.id:
            return reconstruct_route(graph, state, predecessors, cost)
    raise RouteError("NO_ROUTE_FOR_PREFERENCE" if preference == "step_free" else "NO_ROUTE")


def validate_start(graph: AirportGraph, node_id: str, simulation: PassengerSimulation) -> State:
    start = graph.nodes_by_id.get(node_id)
    if start is None:
        raise RouteError("NODE_NOT_FOUND", "start_node_id")
    if not simulation.can_start_in(start.access_zone):
        raise RouteError("INVALID_SCREENING_STATE", "simulation.initial_screening_state")
    return node_id, simulation.initial_screening_state


def settled_states(
    graph: AirportGraph, initial: State, preference: Preference, simulation: PassengerSimulation,
    predecessors: Predecessors,
) -> Iterator[tuple[State, int]]:
    """Yield minimum costs in heap order. Callers can stop before expanding the last target."""
    best: dict[State, int] = {initial: 0}
    queue = [(0, initial)]
    while queue:
        cost, state = heappop(queue)
        if cost != best[state]:
            continue  # A later relaxation added a better entry for this state.
        yield state, cost
        node_id, screening_state = state

        origin = graph.nodes_by_id[node_id]
        for edge in graph.outgoing_edges_by_node.get(node_id, ()):
            if preference == "step_free" and (
                edge.step_free_status != "yes" or edge.kind in ("stairs", "escalator")
            ):
                continue
            target = graph.nodes_by_id[edge.to_node_id]
            next_state = next_screening_state(
                origin.access_zone, target.access_zone, screening_state,
                eligible=simulation.eligible,
                authorized_checkpoint=edge.kind == "checkpoint" and node_id in graph.checkpoint_nodes,
            )
            if next_state is None:
                continue
            candidate: State = (target.id, next_state)
            candidate_cost = cost + edge.cost_seconds
            # Stable edge ordering and a strict improvement keep the first equal-cost predecessor.
            if candidate_cost < best.get(candidate, inf):
                best[candidate] = candidate_cost
                predecessors[candidate] = (state, edge)
                heappush(queue, (candidate_cost, candidate))

def reconstruct_route(
    graph: AirportGraph, state: State, predecessors: Predecessors, cost: int,
) -> Route:
    nodes = [graph.nodes_by_id[state[0]]]
    edges = []
    while state in predecessors:
        state, edge = predecessors[state]
        nodes.append(graph.nodes_by_id[state[0]])
        edges.append(edge)
    return Route(tuple(reversed(nodes)), tuple(reversed(edges)), cost)
