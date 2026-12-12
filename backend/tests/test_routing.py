from dataclasses import replace
from random import Random
from unittest import TestCase

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.services.route_access import PassengerSimulation, next_screening_state
from app.services.route_instructions import route_instructions
from app.services.routing import RouteError, calculate_route
from app.services.routing_graph import InvalidGraph, RouteEdge, RouteNode, build_airport_graph, load_airport_graph
from app.services.initialize_database import initialize_database
from support import BOM_PREFIX, TemporaryDatabase

AIRPORT = "fictional-unit"
ELIGIBLE = PassengerSimulation("eligible_departure")


def node(node_id, *, zone="landside", terminal="terminal", floor="ground", level=0, label=None):
    return RouteNode(node_id, AIRPORT, label, terminal, floor, level, "Fictional floor", "illustrative", zone, .5, .5)


def edge(edge_id, start, end, seconds, *, kind="walk", step_free="unknown", distance=None, distance_status=None):
    return RouteEdge(edge_id, AIRPORT, start, end, kind, seconds, step_free, "illustrative", distance, distance_status)


class AlgorithmTests(TestCase):
    def graph(self, nodes, edges, checkpoints=()):
        return build_airport_graph(AIRPORT, nodes, edges, checkpoints)

    def test_minimum_cost_reconstruction_with_cycle_and_obsolete_heap_entry(self):
        graph = self.graph(
            [node(name) for name in "abcd"],
            [edge("slow", "a", "b", 9), edge("quick", "a", "c", 1), edge("join", "c", "b", 1),
             edge("finish", "b", "d", 20), edge("direct", "a", "d", 50), edge("cycle", "c", "a", 1)],
        )
        route = calculate_route(graph, "a", "d")
        self.assertEqual([item.id for item in route.nodes], ["a", "c", "b", "d"])
        self.assertEqual([item.id for item in route.edges], ["quick", "join", "finish"])
        self.assertEqual(route.estimated_travel_time_seconds, 22)
        self.assertEqual(route.distance(), (None, "unavailable"))
        self.assertEqual(route.step_free_status(), "unknown")

    def test_equal_cost_is_deterministic_after_shuffling_input(self):
        nodes = [node(name) for name in "abcd"]
        edges = [
            edge("a-to-c", "a", "c", 2), edge("c-to-d", "c", "d", 3),
            edge("a-to-b", "a", "b", 2), edge("b-to-d", "b", "d", 3),
        ]
        random = Random(29)
        for _ in range(8):
            random.shuffle(nodes)
            random.shuffle(edges)
            route = calculate_route(self.graph(nodes, edges), "a", "d")
            self.assertEqual([item.id for item in route.edges], ["a-to-b", "b-to-d"])
            self.assertEqual(route.estimated_travel_time_seconds, 5)

    def test_parallel_edges_use_exact_first_equal_cost_edge_and_filter_step_free(self):
        nodes = [node("a"), node("b", floor="upper", level=1)]
        edges = [
            edge("b-elevator", "a", "b", 4, kind="elevator", step_free="yes"),
            edge("a-stairs", "a", "b", 4, kind="stairs", step_free="no"),
        ]
        graph = self.graph(nodes, edges)
        self.assertEqual([item.id for item in calculate_route(graph, "a", "b").edges], ["a-stairs"])
        self.assertEqual([item.id for item in calculate_route(graph, "a", "b", "step_free").edges], ["b-elevator"])

    def test_directed_disconnected_and_unknown_endpoints(self):
        graph = self.graph([node(name) for name in "abc"], [edge("forward", "a", "b", 3)])
        for start, end, code, field in (
            ("b", "a", "NO_ROUTE", None), ("a", "c", "NO_ROUTE", None),
            ("x", "a", "NODE_NOT_FOUND", "start_node_id"), ("a", "x", "NODE_NOT_FOUND", "destination_node_id"),
            ("x", "x", "NODE_NOT_FOUND", "start_node_id"),
        ):
            with self.subTest(start=start, end=end), self.assertRaises(RouteError) as result:
                calculate_route(graph, start, end)
            self.assertEqual((result.exception.code, result.exception.field), (code, field))

    def test_same_node_has_no_travel_or_accessibility_claim(self):
        route = calculate_route(self.graph([node("a")], []), "a", "a", "step_free")
        self.assertEqual([item.id for item in route.nodes], ["a"])
        self.assertEqual(route.edges, ())
        self.assertEqual(route.estimated_travel_time_seconds, 0)
        self.assertEqual(route.distance(), (0, "not_applicable"))
        self.assertEqual(route.step_free_status(), "not_applicable")
        self.assertEqual([step.type for step in route_instructions(route)], ["already_there"])

    def test_all_segments_required_for_distance_and_estimate_provenance(self):
        nodes = [node(name) for name in "abc"]
        first = edge("ab", "a", "b", 3, step_free="yes", distance=4.25, distance_status="verified")
        second = edge("bc", "b", "c", 7, step_free="yes", distance=6.75, distance_status="verified")
        for final, metres, status in (
            (second, 11.0, "verified"),
            (replace(second, distance_status="estimated"), 11.0, "estimated"),
            (replace(second, distance_m=None, distance_status=None), None, "unavailable"),
        ):
            with self.subTest(status=status):
                graph = self.graph(nodes, [first, final])
                for preference in ("fastest", "step_free"):
                    route = calculate_route(graph, "a", "c", preference)
                    self.assertEqual(route.distance(), (metres, status))
                    self.assertEqual(route.estimated_travel_time_seconds, 10)
                with self.assertRaisesRegex(RouteError, "DISTANCE_UNAVAILABLE"):
                    calculate_route(graph, "a", "c", "shortest_distance")

    def test_unknown_and_negative_accessibility_never_fall_back(self):
        for status in ("unknown", "no"):
            with self.subTest(status=status):
                graph = self.graph([node("a"), node("b")], [edge("walk", "a", "b", 2, step_free=status)])
                self.assertEqual(calculate_route(graph, "a", "b").estimated_travel_time_seconds, 2)
                with self.assertRaisesRegex(RouteError, "NO_ROUTE_FOR_PREFERENCE"):
                    calculate_route(graph, "a", "b", "step_free")

    def test_invalid_weights_and_inconsistent_graph_records(self):
        nodes = [node("a"), node("b")]
        valid = edge("valid", "a", "b", 2)
        for change in (
            {"cost_seconds": 0}, {"cost_seconds": -3}, {"cost_seconds": 1.5}, {"cost_seconds": True},
            {"to_node_id": "missing"}, {"to_node_id": "a"}, {"airport_id": "another"},
            {"distance_m": float("inf"), "distance_status": "estimated"}, {"distance_status": "verified"},
            {"kind": "elevator"}, {"kind": "bogus"}, {"step_free_status": "maybe"},
            {"verification_status": "unknown"},
        ):
            with self.subTest(change=change), self.assertRaises(InvalidGraph):
                self.graph(nodes, [replace(valid, **change)])
        with self.assertRaises(InvalidGraph):
            self.graph(nodes, [valid, replace(valid, id="duplicate")])
        with self.assertRaises(InvalidGraph):
            self.graph([node("a"), replace(node("b"), airport_id="another")], [valid])

    def test_screened_access_validation_and_direction(self):
        graph = self.graph(
            [node("entry"), node("checkpoint"), node("screened", zone="screened"), node("gate", zone="screened")],
            [edge("walk", "entry", "checkpoint", 2), edge("screen", "checkpoint", "screened", 5, kind="checkpoint"),
             edge("finish", "screened", "gate", 3)],
            ["checkpoint"],
        )
        self.assertEqual(calculate_route(graph, "entry", "checkpoint").estimated_travel_time_seconds, 2)
        self.assertEqual([item.kind for item in calculate_route(graph, "entry", "gate", simulation=ELIGIBLE).edges],
                         ["walk", "checkpoint", "walk"])
        screened = PassengerSimulation("eligible_departure", "screened")
        self.assertEqual(calculate_route(graph, "screened", "gate", simulation=screened).estimated_travel_time_seconds, 3)
        with self.assertRaisesRegex(RouteError, "NO_ROUTE"):
            calculate_route(graph, "screened", "entry", simulation=screened)
        with self.assertRaisesRegex(RouteError, "SCREENED_ACCESS_REQUIRED"):
            calculate_route(graph, "entry", "gate")
        for start, simulation in (
            ("entry", screened), ("screened", ELIGIBLE),
            ("screened", PassengerSimulation("landside_only", "screened")),
        ):
            with self.subTest(start=start, simulation=simulation), self.assertRaisesRegex(RouteError, "INVALID_SCREENING_STATE"):
                calculate_route(graph, start, start, simulation=simulation)

    def test_loader_rules_reject_bypass_reverse_checkpoint_and_wrong_floor(self):
        nodes = [node("land"), node("secure", zone="screened"), node("staff", zone="restricted"),
                 node("upper", floor="upper", level=1)]
        tests = [
            (edge("bypass", "land", "secure", 1), ["land"]),
            (edge("reverse", "secure", "land", 1, kind="checkpoint"), ["secure"]),
            (edge("unapproved", "land", "secure", 1, kind="checkpoint"), []),
            (edge("staff-shortcut", "land", "staff", 1), []),
            (edge("invalid-walk", "land", "upper", 1), []),
        ]
        for record, checkpoints in tests:
            with self.subTest(record=record.id), self.assertRaises(InvalidGraph):
                self.graph(nodes, [record], checkpoints)

    def test_isolated_exit_policy_resets_screening_and_requires_new_checkpoint(self):
        self.assertIsNone(next_screening_state("screened", "landside", "screened", eligible=True))
        state = next_screening_state("screened", "landside", "screened", eligible=True, authorized_exit=True)
        self.assertEqual(state, "unscreened")
        self.assertIsNone(next_screening_state("landside", "screened", state, eligible=True))
        self.assertIsNone(next_screening_state("landside", "screened", state, eligible=False, authorized_checkpoint=True))
        self.assertEqual(next_screening_state("landside", "screened", state, eligible=True, authorized_checkpoint=True),
                         "screened")
        self.assertIsNone(next_screening_state("screened", "restricted", "screened", eligible=True))

    def test_instruction_ranges_cover_walking_and_individual_transitions(self):
        graph = self.graph(
            [node("a"), node("b"), node("c", label="Checkpoint C"), node("d", zone="screened"),
             node("e", zone="screened", floor="upper", level=1, label="Upper junction")],
            [edge("ab", "a", "b", 1), edge("bc", "b", "c", 1), edge("cd", "c", "d", 1, kind="checkpoint"),
             edge("de", "d", "e", 1, kind="elevator")],
            ["c"],
        )
        instructions = route_instructions(calculate_route(graph, "a", "e", simulation=ELIGIBLE))
        self.assertEqual([item.type for item in instructions], ["start", "walk", "screening", "elevator", "arrive"])
        self.assertEqual([(item.edge_start_index, item.edge_end_index) for item in instructions[1:-1]],
                         [(0, 1), (2, 2), (3, 3)])
        self.assertEqual([item.node_index for item in instructions], [0, 2, 3, 4, 4])
        self.assertIn("selected starting point", instructions[0].text)
        self.assertIn("Checkpoint C", instructions[2].text)
        self.assertIn("level 1", instructions[3].text)


class LoadedGraphTests(TemporaryDatabase):
    def setUp(self):
        super().setUp()
        initialize_database(self.engine, self.combined_datasets())

    def test_independent_airport_graphs_and_restricted_records_filtered(self):
        with Session(self.engine) as session:
            bom = load_airport_graph(session, "bom")
            fictional = load_airport_graph(session, "test-fictional")
        self.assertTrue(set(bom.nodes_by_id).isdisjoint(fictional.nodes_by_id))
        self.assertNotIn("test-fictional-staff", fictional.nodes_by_id)
        self.assertNotIn("test-fictional-staff", fictional.outgoing_edges_by_node)
        self.assertNotIn("test-fictional-service", fictional.nodes_by_id)
        for endpoint in ("test-fictional-staff", "test-fictional-g0"):
            with self.assertRaisesRegex(RouteError, "NODE_NOT_FOUND"):
                calculate_route(bom, BOM_PREFIX + "entrance-a", endpoint)
        with self.assertRaisesRegex(RouteError, "NODE_NOT_FOUND"):
            calculate_route(fictional, "test-fictional-g0", "test-fictional-staff")

    def test_fictional_interfloor_fastest_escalator_and_step_free_elevator(self):
        with Session(self.engine) as session:
            graph = load_airport_graph(session, "test-fictional")
        fastest = calculate_route(graph, "test-fictional-g0", "test-fictional-g1")
        step_free = calculate_route(graph, "test-fictional-g0", "test-fictional-g1", "step_free")
        self.assertEqual((fastest.edges[0].kind, fastest.estimated_travel_time_seconds), ("escalator", 35))
        self.assertEqual((step_free.edges[0].kind, step_free.estimated_travel_time_seconds), ("elevator", 50))
        self.assertEqual([node.floor_level for node in step_free.nodes], [0, 1])
        self.assertEqual(step_free.step_free_status(), "yes")
        self.assertEqual([edge.kind for edge in graph.outgoing_edges_by_node["test-fictional-g0"]],
                         ["elevator", "escalator", "stairs"])
        with self.assertRaisesRegex(RouteError, "NO_ROUTE"):
            calculate_route(graph, "test-fictional-g1", "test-fictional-g0")

    def test_disconnected_floor_and_terminal_stay_disconnected(self):
        with Session(self.engine) as session, session.begin():
            # One isolated node on a second terminal, one on an otherwise empty floor in the first.
            session.execute(text(
                "INSERT INTO floors (id, airport_id, terminal_id, level, label, verification_status) "
                "VALUES ('fictional-extra-floor', 'test-fictional', 'test-fictional-t2', 2, 'Isolated floor', 'illustrative')"
            ))
            session.execute(text(
                "INSERT INTO navigation_nodes (id, airport_id, floor_id, x, y, access_zone) VALUES "
                "('t3-isolated', 'test-fictional', 'test-fictional-t3-ground', .4, .4, 'landside'), "
                "('upper-isolated', 'test-fictional', 'fictional-extra-floor', .4, .4, 'landside')"
            ))
        with Session(self.engine) as session:
            graph = load_airport_graph(session, "test-fictional")
        for endpoint in ("t3-isolated", "upper-isolated"):
            with self.subTest(endpoint=endpoint), self.assertRaisesRegex(RouteError, "NO_ROUTE"):
                calculate_route(graph, "test-fictional-g0", endpoint)
