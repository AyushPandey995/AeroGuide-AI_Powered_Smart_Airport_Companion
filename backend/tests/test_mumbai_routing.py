from collections import Counter
from dataclasses import replace
from math import inf

from sqlalchemy.orm import Session

from app.services.initialize_database import initialize_database
from app.services.route_access import PassengerSimulation
from app.services.routing import RouteError, calculate_route
from app.services.routing_graph import load_airport_graph
from support import TemporaryDatabase

ELIGIBLE = PassengerSimulation("eligible_departure")


def reference_costs(nodes, edges, checkpoint_nodes, start, *, eligible=True, use_checkpoints=True):
    """Bellman-Ford over independently enumerated legal transitions from the raw dataset."""
    zones = {node.id: node.access_zone for node in nodes if node.access_zone in ("landside", "screened")}
    states = {(node_id, zone == "screened") for node_id, zone in zones.items()}
    transitions = []
    for edge in edges:
        origin = zones.get(edge.from_node_id)
        target = zones.get(edge.to_node_id)
        if origin == target == "landside" and edge.kind == "walk":
            transitions.append(((edge.from_node_id, False), (edge.to_node_id, False), edge.cost_seconds))
        if origin == target == "screened" and edge.kind == "walk" and eligible:
            transitions.append(((edge.from_node_id, True), (edge.to_node_id, True), edge.cost_seconds))
        if (
            origin == "landside" and target == "screened" and edge.kind == "checkpoint"
            and edge.from_node_id in checkpoint_nodes and eligible and use_checkpoints
        ):
            transitions.append(((edge.from_node_id, False), (edge.to_node_id, True), edge.cost_seconds))

    costs = dict.fromkeys(states, inf)
    costs[(start, False)] = 0
    for _ in range(len(states) - 1):
        updated = costs.copy()
        for source, target, weight in transitions:
            updated[target] = min(updated[target], costs[source] + weight)
        if updated == costs:
            break
        costs = updated
    return costs


class MumbaiRoutingTests(TemporaryDatabase):
    def setUp(self):
        super().setUp()
        initialize_database(self.engine)
        self.nodes, self.edges, self.facilities = self.demo_graph()
        self.node_zones = {row.id: row.access_zone for row in self.nodes}
        self.checkpoint_nodes = {row.node_id for row in self.facilities if row.category_id == "security-checkpoint"}
        self.entrances = sorted(row.node_id for row in self.facilities if row.category_id == "entrance")
        self.gates = sorted(row.node_id for row in self.facilities if row.category_id == "boarding-gate")
        with Session(self.engine) as session:
            self.graph = load_airport_graph(session, "bom")

    def assert_permitted_path(self, route, *, starts_screened=False):
        screened = starts_screened
        raw_edges = {edge.id: edge for edge in self.edges}
        self.assertEqual(len(route.nodes), len(route.edges) + 1)
        self.assertNotIn("restricted", {self.node_zones[node.id] for node in route.nodes})
        for start, edge, end in zip(route.nodes, route.edges, route.nodes[1:]):
            self.assertEqual((edge.from_node_id, edge.to_node_id), (start.id, end.id))
            original = raw_edges[edge.id]
            self.assertEqual((original.from_node_id, original.to_node_id), (start.id, end.id))
            self.assertEqual(edge.cost_seconds, original.cost_seconds)
            self.assertEqual(screened, self.node_zones[start.id] == "screened")
            if self.node_zones[start.id] != self.node_zones[end.id]:
                self.assertFalse(screened)
                self.assertIn(start.id, self.checkpoint_nodes)
                self.assertEqual(original.kind, "checkpoint")
                self.assertEqual(self.node_zones[end.id], "screened")
                screened = True
            else:
                self.assertEqual(original.kind, "walk")
        self.assertEqual(screened, self.node_zones[route.nodes[-1].id] == "screened")
        self.assertEqual(route.estimated_travel_time_seconds, sum(edge.cost_seconds for edge in route.edges))

    def test_all_twelve_eligible_gate_routes_match_independent_minimum_cost(self):
        self.assertEqual((len(self.entrances), len(self.gates), len(self.checkpoint_nodes)), (2, 6, 2))
        passed = 0
        for entrance in self.entrances:
            expected = reference_costs(self.nodes, self.edges, self.checkpoint_nodes, entrance)
            for gate in self.gates:
                with self.subTest(entrance=entrance, gate=gate):
                    route = calculate_route(self.graph, entrance, gate, simulation=ELIGIBLE)
                    self.assertEqual((route.nodes[0].id, route.nodes[-1].id), (entrance, gate))
                    self.assertEqual(sum(edge.kind == "checkpoint" for edge in route.edges), 1)
                    self.assert_permitted_path(route)
                    self.assertEqual(route.estimated_travel_time_seconds, expected[(gate, True)])
                    passed += 1
        self.assertEqual(passed, 12)

    def test_all_twelve_ineligible_gate_routes_are_denied(self):
        for entrance in self.entrances:
            expected = reference_costs(self.nodes, self.edges, self.checkpoint_nodes, entrance, eligible=False)
            for gate in self.gates:
                with self.subTest(entrance=entrance, gate=gate):
                    self.assertEqual(expected[(gate, True)], inf)
                    with self.assertRaisesRegex(RouteError, "SCREENED_ACCESS_REQUIRED"):
                        calculate_route(self.graph, entrance, gate)

    def test_removing_authorized_checkpoints_disconnects_all_twelve_gate_routes(self):
        removed = [edge for edge in self.edges if edge.kind == "checkpoint" and edge.from_node_id in self.checkpoint_nodes]
        self.assertEqual(len(removed), 2)
        ids = {edge.id for edge in removed}
        graph = replace(self.graph, outgoing_edges_by_node={
            node_id: tuple(edge for edge in group if edge.id not in ids)
            for node_id, group in self.graph.outgoing_edges_by_node.items()
        })
        for entrance in self.entrances:
            expected = reference_costs(self.nodes, self.edges, self.checkpoint_nodes, entrance, use_checkpoints=False)
            for gate in self.gates:
                with self.subTest(entrance=entrance, gate=gate):
                    self.assertEqual(expected[(gate, True)], inf)
                    with self.assertRaisesRegex(RouteError, "NO_ROUTE"):
                        calculate_route(graph, entrance, gate, simulation=ELIGIBLE)

    def test_facility_routes_from_both_entrances_for_each_scenario(self):
        facility_zones = Counter(self.node_zones[row.node_id] for row in self.facilities)
        self.assertEqual(facility_zones, {"landside": 20, "screened": 21})
        reached = Counter()
        for entrance in self.entrances:
            for facility in self.facilities:
                with self.subTest(entrance=entrance, facility=facility.id):
                    route = calculate_route(self.graph, entrance, facility.node_id, simulation=ELIGIBLE)
                    self.assertEqual(route.nodes[-1].id, facility.node_id)
                    self.assert_permitted_path(route)
                    reached["eligible"] += 1
                    if self.node_zones[facility.node_id] == "landside":
                        landside = calculate_route(self.graph, entrance, facility.node_id)
                        self.assertEqual(landside.nodes[-1].id, facility.node_id)
                        self.assert_permitted_path(landside)
                        self.assertTrue(all(node.access_zone == "landside" for node in landside.nodes))
                        reached["landside"] += 1
                    else:
                        with self.assertRaisesRegex(RouteError, "SCREENED_ACCESS_REQUIRED"):
                            calculate_route(self.graph, entrance, facility.node_id)
                        reached["intentional_denials"] += 1
        self.assertEqual(reached, {"eligible": 82, "landside": 40, "intentional_denials": 42})

    def test_mumbai_accessibility_and_distance_stay_unavailable(self):
        self.assertEqual(Counter(edge.step_free_status for edge in self.edges), {"unknown": 99})
        self.assertTrue(all(edge.distance_m is None for edge in self.edges))
        for entrance in self.entrances:
            for gate in self.gates:
                with self.subTest(entrance=entrance, gate=gate):
                    with self.assertRaisesRegex(RouteError, "NO_ROUTE_FOR_PREFERENCE"):
                        calculate_route(self.graph, entrance, gate, "step_free", ELIGIBLE)
                    with self.assertRaisesRegex(RouteError, "DISTANCE_UNAVAILABLE"):
                        calculate_route(self.graph, entrance, gate, "shortest_distance", ELIGIBLE)
