from dataclasses import dataclass
from typing import Literal

Eligibility = Literal["landside_only", "eligible_departure"]
ScreeningState = Literal["unscreened", "screened"]
AccessZone = Literal["landside", "screened", "restricted"]


@dataclass(frozen=True)
class PassengerSimulation:
    eligibility: Eligibility = "landside_only"
    initial_screening_state: ScreeningState = "unscreened"

    @property
    def eligible(self) -> bool:
        return self.eligibility == "eligible_departure"

    def can_start_in(self, zone: AccessZone) -> bool:
        return (
            (zone == "landside" and self.initial_screening_state == "unscreened")
            or (zone == "screened" and self.initial_screening_state == "screened" and self.eligible)
        )


def next_screening_state(
    origin: AccessZone,
    destination: AccessZone,
    state: ScreeningState,
    *,
    eligible: bool,
    authorized_checkpoint: bool = False,
    authorized_exit: bool = False,
) -> ScreeningState | None:
    if origin == "landside" and state == "unscreened":
        if destination == "landside":
            return "unscreened"
        if destination == "screened" and eligible and authorized_checkpoint:
            return "screened"
    if origin == "screened" and state == "screened" and eligible:
        if destination == "screened":
            return "screened"
        # Only an isolated policy fixture supplies an exit in Phase B.
        if destination == "landside" and authorized_exit:
            return "unscreened"
    return None
