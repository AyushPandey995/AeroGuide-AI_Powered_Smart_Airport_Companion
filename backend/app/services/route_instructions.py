from dataclasses import dataclass
from typing import Literal

from .routing import Route

InstructionKind = Literal["start", "walk", "screening", "stairs", "elevator", "escalator", "arrive", "already_there"]


@dataclass(frozen=True)
class Instruction:
    type: InstructionKind
    node_index: int
    text: str
    edge_start_index: int | None = None
    edge_end_index: int | None = None


def route_instructions(route: Route) -> list[Instruction]:
    start_label = route.nodes[0].label or "the selected starting point"
    if not route.edges:
        return [Instruction("already_there", 0, f"You are already at {route.nodes[0].label or 'the selected destination'}.")]

    instructions = [Instruction("start", 0, f"Start at {start_label}.")]
    index = 0
    while index < len(route.edges):
        kind = route.edges[index].kind
        first = index
        if kind == "walk":
            # A walking instruction covers every edge up to the next special transition.
            while index + 1 < len(route.edges) and route.edges[index + 1].kind == "walk":
                index += 1
        target = route.nodes[index + 1]
        if kind == "walk":
            waypoint = target.label or ("the destination" if index + 1 == len(route.edges) else "the next junction")
            text = f"Continue towards {waypoint}."
        elif kind == "checkpoint":
            checkpoint = route.nodes[first].label or "the checkpoint"
            instructions.append(Instruction(
                "screening", index + 1, f"Complete simulated screening at {checkpoint} before continuing.",
                first, index,
            ))
            index += 1
            continue
        else:
            transport = "the stairs" if kind == "stairs" else f"the {kind}"
            text = f"Take {transport} to level {target.floor_level}."
        instructions.append(Instruction(kind, index + 1, text, first, index))
        index += 1

    instructions.append(Instruction(
        "arrive", len(route.nodes) - 1, f"Arrive at {route.nodes[-1].label or 'the destination'}.",
    ))
    return instructions


def route_warnings(route: Route) -> list[str]:
    # Floor labels carry the published demonstration wording for each airport bundle.
    illustrative_floors = dict.fromkeys(
        node.floor_label for node in route.nodes if node.floor_verification_status == "illustrative"
    )
    warnings = list(illustrative_floors)
    if illustrative_floors or any(edge.verification_status == "illustrative" for edge in route.edges):
        warnings.append("This route contains illustrative navigation data.")
    warnings.append("Travel times are estimates. Step-free status describes the graph and is not an accessibility certification.")
    warnings.append("Passenger eligibility and screening are simulated and do not confer airport clearance.")
    return warnings
