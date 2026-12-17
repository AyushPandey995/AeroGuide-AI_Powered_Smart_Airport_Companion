from typing import Annotated

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator
from sqlalchemy.exc import SQLAlchemyError

from ..services.facility_search import Outcome, airport_categories, search_facilities
from ..services.route_access import PassengerSimulation
from ..services.route_instructions import route_warnings
from ..services.routing import DistanceStatus, Preference, RouteError
from ..services.routing_graph import AirportNotFound, VerificationStatus
from .airport_data import DatabaseSession
from .routes import AccessibilityResponse, ErrorResponse, RouteValidationHandler, SimulationRequest, route_error

SearchId = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=128, strict=True)]


class DestinationScope(BaseModel):
    model_config = ConfigDict(extra="forbid")

    terminal_id: SearchId | None = None
    floor_id: SearchId | None = None

    @model_validator(mode="after")
    def validate_floor_parent(self):
        if self.floor_id is not None and self.terminal_id is None:
            raise ValueError("A destination floor requires its terminal")
        return self


class FacilitySearchRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    start_node_id: SearchId
    category_ids: list[SearchId] = Field(min_length=1, max_length=64)
    destination_scope: DestinationScope = Field(default_factory=DestinationScope)
    preference: Preference = "fastest"
    simulation: SimulationRequest = Field(default_factory=SimulationRequest)
    limit: int = Field(default=5, ge=1, le=25, strict=True)
    offset: int = Field(default=0, ge=0, le=10000, strict=True)


class CategoryResponse(BaseModel):
    id: str
    name: str


class FacilityResult(BaseModel):
    facility_id: str
    facility_name: str
    category: CategoryResponse
    node_id: str
    terminal_id: str
    terminal_name: str
    floor_id: str
    floor_level: int
    floor_label: str
    estimated_travel_time_seconds: int
    total_distance_m: float | None
    distance_status: DistanceStatus
    checkpoint_required: bool
    verification_status: VerificationStatus
    route_verification_status: VerificationStatus
    accessibility: AccessibilityResponse


class FacilitySearchResponse(BaseModel):
    airport_id: str
    outcome: Outcome
    preference: Preference
    total_reachable: int
    limit: int
    offset: int
    has_more: bool
    results: list[FacilityResult]
    warnings: list[str]


class FacilityValidationHandler(RouteValidationHandler):
    public_request_fields = {
        ("airport_id",), ("start_node_id",), ("category_ids",), ("destination_scope",),
        ("destination_scope", "terminal_id"), ("destination_scope", "floor_id"),
        ("preference",), ("simulation",), ("simulation", "eligibility"),
        ("simulation", "initial_screening_state"), ("limit",), ("offset",),
    }


router = APIRouter(
    prefix="/api/airports", tags=["Facility finder"], route_class=FacilityValidationHandler,
    responses={status: {"model": ErrorResponse} for status in (403, 404, 409, 422, 503)},
)


@router.get("/{airport_id}/facility-categories", response_model=list[CategoryResponse])
def list_facility_categories(airport_id: SearchId, session: DatabaseSession):
    try:
        return [CategoryResponse(id=category_id, name=name) for category_id, name in airport_categories(session, airport_id)]
    except AirportNotFound:
        return route_error("AIRPORT_NOT_FOUND", "airport_id")
    except SQLAlchemyError:
        return route_error("ROUTING_UNAVAILABLE")


@router.post("/{airport_id}/facilities/nearest", response_model=FacilitySearchResponse)
def nearest_facilities(airport_id: SearchId, payload: FacilitySearchRequest, session: DatabaseSession):
    try:
        page = search_facilities(
            session, airport_id, payload.start_node_id, payload.category_ids, payload.preference,
            PassengerSimulation(payload.simulation.eligibility, payload.simulation.initial_screening_state),
            terminal_id=payload.destination_scope.terminal_id, floor_id=payload.destination_scope.floor_id,
            limit=payload.limit, offset=payload.offset,
        )
    except AirportNotFound:
        return route_error("AIRPORT_NOT_FOUND", "airport_id")
    except RouteError as error:
        return route_error(error.code, error.field)
    except (SQLAlchemyError, ValueError, TypeError):
        return route_error("ROUTING_UNAVAILABLE")

    entries = []
    warnings = dict.fromkeys(route_warnings(page.start_route))
    for facility, category_name, terminal_name, route in page.entries:
        destination = route.nodes[-1]
        distance, distance_status = route.distance()
        warnings.update(dict.fromkeys(route_warnings(route)))
        illustrative = (
            any(node.floor_verification_status == "illustrative" for node in route.nodes)
            or any(edge.verification_status == "illustrative" for edge in route.edges)
        )
        entries.append(FacilityResult(
            facility_id=facility.id, facility_name=facility.name,
            category=CategoryResponse(id=facility.category_id, name=category_name), node_id=destination.id,
            terminal_id=destination.terminal_id, terminal_name=terminal_name,
            floor_id=destination.floor_id, floor_level=destination.floor_level, floor_label=destination.floor_label,
            estimated_travel_time_seconds=route.estimated_travel_time_seconds,
            total_distance_m=distance, distance_status=distance_status,
            checkpoint_required=any(edge.kind == "checkpoint" for edge in route.edges),
            verification_status=facility.verification_status,
            route_verification_status="illustrative" if illustrative else "verified",
            accessibility=AccessibilityResponse(step_free_status=route.step_free_status()),
        ))
    return FacilitySearchResponse(
        airport_id=airport_id, outcome=page.outcome, preference=payload.preference,
        total_reachable=page.total_reachable, limit=payload.limit, offset=payload.offset,
        has_more=payload.offset + len(entries) < page.total_reachable, results=entries, warnings=list(warnings),
    )
