from collections import defaultdict
from collections.abc import Iterable
from dataclasses import dataclass
from math import isfinite
from typing import Literal

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Airport, Facility, Floor, NavigationEdge, NavigationNode, Terminal
from .route_access import AccessZone

EdgeKind = Literal["walk", "checkpoint", "stairs", "elevator", "escalator"]
StepFreeStatus = Literal["yes", "no", "unknown"]
VerificationStatus = Literal["verified", "illustrative"]
MeasuredDistanceStatus = Literal["verified", "estimated"]
VERTICAL_KINDS = ("stairs", "elevator", "escalator")


class AirportNotFound(LookupError):
    pass


class InvalidGraph(ValueError):
    pass


@dataclass(frozen=True)
class RouteNode:
    id: str
    airport_id: str
    label: str | None
    terminal_id: str
    floor_id: str
    floor_level: int
    floor_label: str
    floor_verification_status: VerificationStatus
    access_zone: AccessZone
    x: float
    y: float


@dataclass(frozen=True)
class RouteEdge:
    id: str
    airport_id: str
    from_node_id: str
    to_node_id: str
    kind: EdgeKind
    cost_seconds: int
    step_free_status: StepFreeStatus
    verification_status: VerificationStatus
    distance_m: float | None = None
    distance_status: MeasuredDistanceStatus | None = None


@dataclass(frozen=True)
class AirportGraph:
    airport_id: str
    nodes_by_id: dict[str, RouteNode]
    outgoing_edges_by_node: dict[str, tuple[RouteEdge, ...]]
    checkpoint_nodes: frozenset[str]


def build_airport_graph(
    airport_id: str,
    nodes: Iterable[RouteNode],
    edges: Iterable[RouteEdge],
    checkpoint_nodes: Iterable[str] = (),
) -> AirportGraph:
    nodes_by_id = {}
    for node in nodes:
        if (
            not isinstance(node.id, str) or not node.id.strip() or node.id in nodes_by_id or node.airport_id != airport_id
            or node.access_zone not in ("landside", "screened", "restricted")
            or type(node.floor_level) is not int or not isinstance(node.floor_label, str)
            or (node.label is not None and not isinstance(node.label, str))
            or node.floor_verification_status not in ("verified", "illustrative")
            or type(node.x) not in (float, int) or type(node.y) not in (float, int)
            or not (0 <= node.x <= 1 and 0 <= node.y <= 1)
        ):
            raise InvalidGraph("Invalid navigation node")
        nodes_by_id[node.id] = node

    checkpoints = frozenset(checkpoint_nodes)
    if not checkpoints <= nodes_by_id.keys():
        raise InvalidGraph("Checkpoint facility has no node in the airport")

    outgoing = defaultdict(list)
    seen_ids = set()
    seen_connections = set()
    for edge in edges:
        start = nodes_by_id.get(edge.from_node_id)
        end = nodes_by_id.get(edge.to_node_id)
        connection = (edge.from_node_id, edge.to_node_id, edge.kind)
        if (
            not isinstance(edge.id, str) or not edge.id.strip() or edge.id in seen_ids or connection in seen_connections
            or edge.airport_id != airport_id or start is None or end is None or start.id == end.id
        ):
            raise InvalidGraph("Invalid navigation edge identity or ownership")
        seen_ids.add(edge.id)
        seen_connections.add(connection)
        validate_edge(edge, start, end, checkpoints)
        if "restricted" not in (start.access_zone, end.access_zone):
            outgoing[start.id].append(edge)

    passenger_nodes = {node_id: node for node_id, node in nodes_by_id.items() if node.access_zone != "restricted"}
    return AirportGraph(
        airport_id,
        passenger_nodes,
        {node_id: tuple(sorted(group, key=lambda edge: (edge.to_node_id, edge.id)))
         for node_id, group in outgoing.items()},
        checkpoints.intersection(passenger_nodes),
    )


def validate_edge(edge: RouteEdge, start: RouteNode, end: RouteNode, checkpoints: frozenset[str]) -> None:
    if type(edge.cost_seconds) is not int or edge.cost_seconds <= 0:
        raise InvalidGraph("Edge travel cost must be a positive integer")
    if edge.step_free_status not in ("yes", "no", "unknown") or (
        edge.kind in ("stairs", "escalator") and edge.step_free_status == "yes"
    ):
        raise InvalidGraph("Invalid edge accessibility")
    if edge.verification_status not in ("verified", "illustrative"):
        raise InvalidGraph("Invalid edge verification status")
    if edge.distance_m is None:
        if edge.distance_status is not None:
            raise InvalidGraph("Distance status without a distance")
    elif not (
        type(edge.distance_m) in (int, float) and isfinite(edge.distance_m)
        and edge.distance_m > 0 and edge.distance_status in ("verified", "estimated")
    ):
        raise InvalidGraph("Invalid measured distance")

    same_floor = start.floor_id == end.floor_id
    if edge.kind == "checkpoint":
        if not (
            same_floor and (start.access_zone, end.access_zone) == ("landside", "screened")
            and start.id in checkpoints
        ):
            raise InvalidGraph("Invalid directed checkpoint transition")
    elif edge.kind == "walk":
        if not same_floor or start.access_zone != end.access_zone:
            raise InvalidGraph("Walk cannot change floors or access zones")
    elif edge.kind in VERTICAL_KINDS:
        if same_floor or start.terminal_id != end.terminal_id or start.access_zone != end.access_zone:
            raise InvalidGraph("Invalid floor-changing connection")
    else:
        raise InvalidGraph("Unsupported connection kind")


def load_airport_graph(session: Session, airport_id: str) -> AirportGraph:
    if session.get(Airport, airport_id) is None:
        raise AirportNotFound

    nodes = []
    node_rows = session.execute(
        select(NavigationNode, Floor, Terminal).select_from(NavigationNode)
        .outerjoin(Floor, NavigationNode.floor_id == Floor.id)
        .outerjoin(Terminal, Floor.terminal_id == Terminal.id)
        .where(NavigationNode.airport_id == airport_id)
    )
    for node, floor, terminal in node_rows:
        if floor is None or terminal is None or floor.airport_id != airport_id or terminal.airport_id != airport_id:
            raise InvalidGraph("Navigation node has no airport-owned floor and terminal")
        if floor.verification_status == "verified" and not (floor.source_url and floor.verified_on):
            raise InvalidGraph("Missing floor verification source")
        nodes.append(RouteNode(
            node.id, node.airport_id, node.label, terminal.id, floor.id, floor.level, floor.label,
            floor.verification_status, node.access_zone, node.x, node.y,
        ))

    edges = []
    for edge in session.scalars(select(NavigationEdge).where(NavigationEdge.airport_id == airport_id)):
        if "verified" in (edge.verification_status, edge.distance_status) and not (edge.source_url and edge.verified_on):
            raise InvalidGraph("Missing edge verification source")
        edges.append(RouteEdge(
            edge.id, edge.airport_id, edge.from_node_id, edge.to_node_id, edge.kind, edge.cost_seconds,
            edge.step_free_status, edge.verification_status, edge.distance_m, edge.distance_status,
        ))

    checkpoints = session.scalars(select(Facility.node_id).join(NavigationNode).where(
        NavigationNode.airport_id == airport_id, Facility.category_id == "security-checkpoint",
    ))
    return build_airport_graph(airport_id, nodes, edges, checkpoints)
