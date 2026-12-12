from collections import Counter, defaultdict, deque

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import NavigationEdge
from app.services.initialize_database import initialize_database
from support import TemporaryDatabase


def traverse(start, edges, allow_edge):
    """Follow directed edges reachable under the scenario rules. No route costs are used."""
    outgoing = defaultdict(list)
    for edge in edges:
        outgoing[edge.from_node_id].append(edge)
    visited = {start}
    pending = deque([start])
    while pending:
        for edge in outgoing[pending.popleft()]:
            if allow_edge(edge) and edge.to_node_id not in visited:
                visited.add(edge.to_node_id)
                pending.append(edge.to_node_id)
    return visited


class DemoConnectivityTests(TemporaryDatabase):
    def setUp(self):
        super().setUp()
        initialize_database(self.engine)
        nodes, self.edges, self.facilities = self.demo_graph()
        self.nodes = {node.id: node for node in nodes}
        self.entrances = self.facility_nodes("entrance")
        self.gates = self.facility_nodes("boarding-gate")
        self.checkpoint_nodes = self.facility_nodes("security-checkpoint")
        self.checkpoints = [edge for edge in self.edges if edge.kind == "checkpoint"]

    def facility_nodes(self, category):
        return {row.node_id for row in self.facilities if row.category_id == category}

    def passenger_reach(self, start, *, boarding_pass, eligible, screening_completed):
        # Test-only passenger simulation. A pass alone never changes the screening state.
        outgoing = defaultdict(list)
        for edge in self.edges:
            outgoing[edge.from_node_id].append(edge)
        visited = {(start, False)}
        pending = deque(visited)
        while pending:
            node_id, screened = pending.popleft()
            for edge in outgoing[node_id]:
                origin = self.nodes[edge.from_node_id].access_zone
                destination = self.nodes[edge.to_node_id].access_zone
                if "restricted" in (origin, destination):
                    continue
                if origin == "landside" and destination == "screened":
                    if not (edge.kind == "checkpoint" and node_id in self.checkpoint_nodes
                            and boarding_pass and eligible and screening_completed):
                        continue
                    next_state = (edge.to_node_id, True)
                elif origin == destination and edge.kind != "checkpoint" and (destination != "screened" or screened):
                    next_state = (edge.to_node_id, screened)
                else:
                    continue
                if next_state not in visited:
                    visited.add(next_state)
                    pending.append(next_state)
        return visited

    def test_all_required_categories_repetitions_and_map_labels(self):
        counts = Counter(row.category_id for row in self.facilities)
        self.assertEqual(set(counts), {
            "entrance", "exit", "check-in", "security-checkpoint", "boarding-gate", "washroom-men",
            "washroom-women", "washroom-accessible", "cafe", "restaurant", "food-court", "bookshop",
            "retail", "duty-free", "charging", "drinking-water", "lounge", "seating", "baby-care",
            "information", "lost-and-found", "first-aid", "pharmacy", "atm", "currency-exchange",
            "elevator", "escalator", "stairs",
        })
        self.assertEqual(len(self.entrances), 2)
        self.assertEqual(len(self.checkpoints), 2)
        self.assertEqual(len(self.gates), 6)
        self.assertTrue(40 <= len(self.nodes) <= 60)
        for category in ("charging", "washroom-men", "washroom-women", "washroom-accessible"):
            self.assertGreaterEqual(counts[category], 2)
        self.assertTrue(all(row.node_id in self.nodes and row.name and row.verification_status == "illustrative"
                            for row in self.facilities))
        self.assertTrue(all(node.latitude is None and node.longitude is None for node in self.nodes.values()))
        self.assertTrue(all(edge.verification_status == "illustrative" and edge.distance_m is None
                            for edge in self.edges))

    def test_eligible_passenger_reaches_every_gate_from_each_entrance(self):
        tested = 0
        for entrance in sorted(self.entrances):
            reached = self.passenger_reach(entrance, boarding_pass=True, eligible=True, screening_completed=True)
            self.assertIn((entrance, False), reached)
            for gate in sorted(self.gates):
                with self.subTest(entrance=entrance, gate=gate):
                    self.assertIn((gate, True), reached)
                    self.assertNotIn((gate, False), reached)
                    tested += 1
        self.assertEqual(tested, 12)

    def test_bypass_check_uses_raw_graph_with_authorized_transitions_removed(self):
        authorized = {edge.id for edge in self.checkpoints if edge.from_node_id in self.checkpoint_nodes}
        self.assertEqual(len(authorized), len(self.checkpoints))
        screened_nodes = {node.id for node in self.nodes.values() if node.access_zone == "screened"}
        for entrance in sorted(self.entrances):
            with self.subTest(entrance=entrance):
                self.assertTrue(self.gates <= traverse(entrance, self.edges, lambda edge: True))
                reachable_without_checkpoints = traverse(entrance, self.edges, lambda edge: edge.id not in authorized)
                self.assertTrue(screened_nodes.isdisjoint(reachable_without_checkpoints))
                self.assertTrue(self.gates.isdisjoint(reachable_without_checkpoints))

    def test_pass_or_eligibility_without_completed_screening_does_not_grant_access(self):
        for entrance in sorted(self.entrances):
            for boarding_pass, eligible, screened in ((True, False, True), (True, True, False), (False, True, True)):
                with self.subTest(entrance=entrance, boarding_pass=boarding_pass, eligible=eligible, screened=screened):
                    reached = self.passenger_reach(entrance, boarding_pass=boarding_pass, eligible=eligible,
                                                   screening_completed=screened)
                    self.assertTrue(all(self.nodes[node].access_zone == "landside" and not cleared
                                        for node, cleared in reached))
                    self.assertTrue(self.gates.isdisjoint(node for node, _ in reached))

    def test_facilities_and_all_passenger_nodes_reachable_under_expected_scenarios(self):
        expected_landside = {row.node_id for row in self.facilities if self.nodes[row.node_id].access_zone == "landside"}
        all_facilities = {row.node_id for row in self.facilities}
        self.assertEqual(len(expected_landside), 20)
        self.assertEqual(len(all_facilities - expected_landside), 21)
        for entrance in sorted(self.entrances):
            with self.subTest(entrance=entrance):
                landside = self.passenger_reach(entrance, boarding_pass=False, eligible=False, screening_completed=False)
                eligible = self.passenger_reach(entrance, boarding_pass=True, eligible=True, screening_completed=True)
                self.assertEqual({node for node, _ in landside} & all_facilities, expected_landside)
                self.assertEqual({node for node, _ in eligible} & all_facilities, all_facilities)
                self.assertEqual({node for node, _ in eligible}, {
                    node.id for node in self.nodes.values() if node.access_zone != "restricted"
                })

    def test_security_boundaries_and_one_way_edges(self):
        for edge in self.edges:
            start, end = self.nodes[edge.from_node_id], self.nodes[edge.to_node_id]
            self.assertNotIn("restricted", (start.access_zone, end.access_zone))
            self.assertEqual(start.floor_id, end.floor_id)
            if edge.kind == "checkpoint":
                self.assertIn(start.id, self.checkpoint_nodes)
                self.assertEqual((start.access_zone, end.access_zone), ("landside", "screened"))
                self.assertFalse(any(other.from_node_id == end.id and other.to_node_id == start.id
                                     for other in self.edges))
            else:
                self.assertEqual(edge.kind, "walk")
                self.assertEqual(start.access_zone, end.access_zone)
        for exit_node in self.facility_nodes("exit"):
            self.assertEqual(traverse(exit_node, self.edges, lambda edge: True), {exit_node})

    def test_restriction_fixture_is_not_connected_to_passenger_graph(self):
        initialize_database(self.engine, self.combined_datasets())
        with Session(self.engine) as session:
            edges = list(session.scalars(select(NavigationEdge).where(NavigationEdge.airport_id == "test-fictional")))
        self.assertEqual(traverse("test-fictional-g0", edges, lambda edge: True), {
            "test-fictional-g0", "test-fictional-g1",
        })
        self.assertEqual(traverse("test-fictional-staff", edges, lambda edge: True), {
            "test-fictional-staff", "test-fictional-service",
        })
