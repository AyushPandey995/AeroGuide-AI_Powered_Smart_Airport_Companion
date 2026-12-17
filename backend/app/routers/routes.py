from typing import Annotated, Literal

from fastapi import APIRouter, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.routing import APIRoute
from pydantic import BaseModel, ConfigDict, Field, StringConstraints
from sqlalchemy.exc import SQLAlchemyError
from starlette.exceptions import HTTPException

from ..services.route_access import AccessZone, Eligibility, PassengerSimulation, ScreeningState
from ..services.route_instructions import Instruction, route_instructions, route_warnings
from ..services.routing import DistanceStatus, Preference, RouteError, calculate_route
from ..services.routing_graph import (
    AirportNotFound, EdgeKind, MeasuredDistanceStatus, StepFreeStatus, VerificationStatus,
    load_airport_graph,
)
from .airport_data import DatabaseSession

Identifier = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, strict=True)]

ERRORS = {
    "AIRPORT_NOT_FOUND": (404, "Airport not found."),
    "NODE_NOT_FOUND": (404, "A requested node was not found in this airport."),
    "SCREENED_ACCESS_REQUIRED": (403, "This destination requires an eligible simulated passenger."),
    "INVALID_REQUEST": (422, "The route request contains missing or invalid fields."),
    "INVALID_SCREENING_STATE": (422, "The simulated screening state is incompatible with the starting location or eligibility."),
    "NO_ROUTE": (409, "No permitted directed route connects these nodes."),
    "NO_ROUTE_FOR_PREFERENCE": (409, "No permitted route meets the step-free preference."),
    "DISTANCE_UNAVAILABLE": (409, "Shortest-distance routing is unavailable."),
    "ROUTING_UNAVAILABLE": (503, "The routing graph is currently unavailable."),
    "DESTINATION_SCOPE_NOT_FOUND": (404, "The destination scope was not found in this airport."),
    "INVALID_FACILITY_CATEGORY": (422, "Choose supported facility categories."),
}
PUBLIC_REQUEST_FIELDS = {
    ("airport_id",), ("start_node_id",), ("destination_node_id",), ("preference",), ("simulation",),
    ("simulation", "eligibility"), ("simulation", "initial_screening_state"),
}


class SimulationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    eligibility: Eligibility = "landside_only"
    initial_screening_state: ScreeningState = "unscreened"


class RouteRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    start_node_id: Identifier
    destination_node_id: Identifier
    preference: Preference = "fastest"
    simulation: SimulationRequest = Field(default_factory=SimulationRequest)


class RouteNodeResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    label: str | None
    terminal_id: str
    floor_id: str
    floor_level: int
    floor_label: str
    floor_verification_status: VerificationStatus
    access_zone: AccessZone
    x: float
    y: float


class RouteEdgeResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    from_node_id: str
    to_node_id: str
    kind: EdgeKind
    cost_seconds: int
    step_free_status: StepFreeStatus
    verification_status: VerificationStatus
    distance_m: float | None
    distance_status: MeasuredDistanceStatus | None


class CheckpointResponse(BaseModel):
    node_index: int
    edge_index: int


class AccessibilityResponse(BaseModel):
    step_free_status: Literal["yes", "no", "unknown", "not_applicable"]


class RouteResponse(BaseModel):
    airport_id: str
    start_node_id: str
    destination_node_id: str
    preference: Preference
    nodes: list[RouteNodeResponse]
    edges: list[RouteEdgeResponse]
    estimated_travel_time_seconds: int
    total_distance_m: float | None
    distance_status: DistanceStatus
    instructions: list[Instruction]
    checkpoints: list[CheckpointResponse]
    accessibility: AccessibilityResponse
    warnings: list[str]


class ErrorDetail(BaseModel):
    code: str
    message: str
    field: str | None = None


class ErrorResponse(BaseModel):
    error: ErrorDetail


def route_error(code: str, field: str | None = None) -> JSONResponse:
    status, message = ERRORS[code]
    body = ErrorResponse(error=ErrorDetail(code=code, message=message, field=field))
    return JSONResponse(status_code=status, content=body.model_dump(exclude_none=True))


class RouteValidationHandler(APIRoute):
    public_request_fields = PUBLIC_REQUEST_FIELDS

    def get_route_handler(self):
        handler = super().get_route_handler()

        async def handle(request: Request):
            if request.query_params:
                return route_error("INVALID_REQUEST")
            try:
                return await handler(request)
            except RequestValidationError as error:
                location = tuple(error.errors()[0]["loc"][1:])
                # Never echo request values or arbitrary keys in validation responses.
                field = ".".join(location) if location in self.public_request_fields else None
                return route_error("INVALID_REQUEST", field)
            except HTTPException as error:
                # FastAPI reports body decoding failures, such as malformed UTF-8, as HTTP 400.
                if error.status_code == 400:
                    return route_error("INVALID_REQUEST")
                raise

        return handle


router = APIRouter(
    prefix="/api/airports", tags=["Routing"], route_class=RouteValidationHandler,
    responses={status: {"model": ErrorResponse} for status in (403, 404, 409, 422, 503)},
)


@router.post("/{airport_id}/routes/calculate", response_model=RouteResponse)
def calculate_airport_route(airport_id: Identifier, payload: RouteRequest, session: DatabaseSession):
    try:
        graph = load_airport_graph(session, airport_id)
    except AirportNotFound:
        return route_error("AIRPORT_NOT_FOUND", "airport_id")
    except (SQLAlchemyError, ValueError, TypeError):
        # Raw SQLite rows can also fail while SQLAlchemy is decoding a malformed value.
        return route_error("ROUTING_UNAVAILABLE")

    try:
        route = calculate_route(
            graph, payload.start_node_id, payload.destination_node_id, payload.preference,
            PassengerSimulation(payload.simulation.eligibility, payload.simulation.initial_screening_state),
        )
    except RouteError as error:
        return route_error(error.code, error.field)

    distance, distance_status = route.distance()
    return RouteResponse(
        airport_id=graph.airport_id,
        start_node_id=route.nodes[0].id,
        destination_node_id=route.nodes[-1].id,
        preference=payload.preference,
        nodes=route.nodes,
        edges=route.edges,
        estimated_travel_time_seconds=route.estimated_travel_time_seconds,
        total_distance_m=distance,
        distance_status=distance_status,
        instructions=route_instructions(route),
        checkpoints=[
            CheckpointResponse(node_index=index, edge_index=index)
            for index, edge in enumerate(route.edges) if edge.kind == "checkpoint"
        ],
        accessibility=AccessibilityResponse(step_free_status=route.step_free_status()),
        warnings=route_warnings(route),
    )
