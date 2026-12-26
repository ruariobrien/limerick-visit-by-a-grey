import importlib.util
import io
import json
import math
import tempfile
import unittest
from contextlib import redirect_stderr
from pathlib import Path


MODULE_PATH = Path(__file__).resolve().parents[1] / "tools" / "build_city.py"
SPEC = importlib.util.spec_from_file_location("build_city", MODULE_PATH)
build_city = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(build_city)


def _geometry(points):
    """Make geometry from latitude/longitude offsets from the map origin."""
    return [
        {"lat": build_city.LAT0 + lat_offset, "lon": build_city.LON0 + lon_offset}
        for lat_offset, lon_offset in points
    ]


def _metric_geometry(points):
    """Make geometry from east/south metre coordinates."""
    longitude_scale = 111320.0 * math.cos(math.radians(build_city.LAT0))
    return [
        {
            "lat": build_city.LAT0 - z / 111270.0,
            "lon": build_city.LON0 + x / longitude_scale,
        }
        for x, z in points
    ]


def _metric_node(point, element_id, tags=None):
    geometry = _metric_geometry([point])[0]
    return {
        "type": "node",
        "id": element_id,
        "lat": geometry["lat"],
        "lon": geometry["lon"],
        "tags": tags or {"natural": "tree"},
    }


def _metric_way(element_id, tags, points):
    return {
        "type": "way",
        "id": element_id,
        "tags": tags,
        "geometry": _metric_geometry(points),
    }


def _closed_geometry():
    return _geometry(
        [
            (0.0, 0.0),
            (0.0, 0.001),
            (0.001, 0.001),
            (0.001, 0.0),
            (0.0, 0.0),
        ]
    )


class ProjectionTests(unittest.TestCase):
    def test_origin_and_directions(self):
        self.assertEqual(build_city.project(52.6697, -8.6255), (0.0, 0.0))
        self.assertLess(build_city.project(52.6698, -8.6255)[1], 0)
        self.assertGreater(build_city.project(52.6697, -8.6254)[0], 0)


class HeightTests(unittest.TestCase):
    def test_height_with_units(self):
        self.assertEqual(build_city.parse_height({"height": "12"}, 1), 12.0)
        self.assertEqual(build_city.parse_height({"height": "12 m"}, 1), 12.0)
        self.assertEqual(build_city.parse_height({"height": "12.5m"}, 1), 12.5)

    def test_levels_and_rubbish_height(self):
        self.assertAlmostEqual(
            build_city.parse_height({"building:levels": "3"}, 1), 11.1
        )
        self.assertEqual(
            build_city.parse_height({"height": "12 rubbish", "building": "house"}, 4),
            build_city.parse_height({"building": "house"}, 4),
        )
        self.assertEqual(
            build_city.parse_height({"height": "not a number"}, 4),
            build_city.parse_height({}, 4),
        )

    def test_defaults_are_repeatable_and_clamped(self):
        first = build_city.parse_height({"building": "house"}, 123)
        self.assertEqual(first, build_city.parse_height({"building": "house"}, 123))
        for element_id in range(20):
            value = build_city.parse_height({"building": "house"}, element_id)
            self.assertGreaterEqual(value, 2.5)
            self.assertLessEqual(value, 60.0)
        self.assertEqual(build_city.parse_height({"height": "100"}, 1), 60.0)
        self.assertEqual(build_city.parse_height({"height": "-4"}, 1), 2.5)


    def test_landmark_height_overrides_tags(self):
        self.assertEqual(
            build_city.parse_height(
                {"height": "3", "building:levels": "2"}, 7374756
            ),
            20.0,
        )
        self.assertEqual(
            build_city.parse_height({"height": "30"}, 87651393), 14.0
        )

    def test_residential_variation_is_narrow(self):
        for kind in ("house", "terrace", "semidetached_house", "detached"):
            for element_id in range(20):
                value = build_city.parse_height({"building": kind}, element_id)
                self.assertGreaterEqual(value, 7.0 * 0.96)
                self.assertLessEqual(value, 7.0 * 1.04)


class StitchTests(unittest.TestCase):
    def test_reversed_line_is_joined(self):
        rings = build_city.stitch_rings(
            [
                [(0, 0), (2, 0)],
                [(2, 2), (2, 0)],
                [(0, 2), (2, 2)],
                [(0, 0), (0, 2)],
            ]
        )
        self.assertEqual(len(rings), 1)
        self.assertEqual(
            rings[0], [(0.0, 0.0), (2.0, 0.0), (2.0, 2.0), (0.0, 2.0)]
        )
        self.assertNotEqual(rings[0][0], rings[0][-1])

    def test_two_separate_rings(self):
        rings = build_city.stitch_rings(
            [
                [(0, 0), (1, 0), (1, 1), (0, 1), (0, 0)],
                [(10, 0), (11, 0), (11, 1), (10, 1), (10, 0)],
            ]
        )
        self.assertEqual(len(rings), 2)
        self.assertEqual([abs(build_city.signed_area(ring)) for ring in rings], [1.0, 1.0])

    def test_unclosed_chain_is_dropped(self):
        self.assertEqual(
            build_city.stitch_rings([[(0, 0), (1, 0), (2, 0)]]), []
        )


class ClipTests(unittest.TestCase):
    def test_fully_inside(self):
        ring = [(0, 0), (10, 0), (10, 10), (0, 10)]
        self.assertEqual(build_city.clip_ring(ring, -1, -1, 11, 11), ring)

    def test_fully_outside(self):
        ring = [(20, 20), (30, 20), (30, 30), (20, 30)]
        self.assertEqual(build_city.clip_ring(ring, 0, 0, 10, 10), [])

    def test_partly_inside(self):
        ring = [(-5, -5), (5, -5), (5, 5), (-5, 5)]
        clipped = build_city.clip_ring(ring, 0, 0, 10, 10)
        self.assertTrue(clipped)
        self.assertAlmostEqual(abs(build_city.signed_area(clipped)), 25.0)
        for x, z in clipped:
            self.assertGreaterEqual(x, 0)
            self.assertGreaterEqual(z, 0)
            self.assertLessEqual(x, 10)
            self.assertLessEqual(z, 10)
        self.assertNotEqual(clipped[0], clipped[-1])


class AreaTests(unittest.TestCase):
    def test_signed_area(self):
        ring = [(0, 0), (2, 0), (2, 1), (0, 1)]
        self.assertEqual(build_city.signed_area(ring), 2.0)
        self.assertEqual(build_city.signed_area(list(reversed(ring))), -2.0)


class ElementOutputTests(unittest.TestCase):
    def test_closed_road_keeps_its_last_point(self):
        geometry = _geometry(
            [(0.0, 0.0), (0.0, 0.001), (0.001, 0.001), (0.0, 0.0)]
        )
        roads = build_city._roads(
            [
                {
                    "type": "way",
                    "id": 1,
                    "tags": {"highway": "path"},
                    "geometry": geometry,
                }
            ]
        )

        self.assertEqual(len(roads), 1)
        self.assertEqual(len(roads[0]["p"]), 4)
        self.assertEqual(roads[0]["p"][0], roads[0]["p"][-1])

    def test_open_road_is_unchanged(self):
        geometry = _geometry([(0.0, 0.0), (0.0, 0.001), (0.001, 0.001)])
        roads = build_city._roads(
            [
                {
                    "type": "way",
                    "id": 1,
                    "tags": {"highway": "path"},
                    "geometry": geometry,
                }
            ]
        )

        self.assertEqual(len(roads), 1)
        self.assertEqual(
            roads[0]["p"],
            build_city._rounded_line(build_city._project_geometry(geometry)),
        )
        self.assertNotEqual(roads[0]["p"][0], roads[0]["p"][-1])

    def test_tunnel_and_covered_lanes_are_marked(self):
        cases = [
            ({"highway": "path", "tunnel": "building_passage"}, 1),
            ({"highway": "path", "tunnel": "yes"}, 1),
            ({"highway": "path", "tunnel": "no"}, None),
            ({"highway": "path", "covered": "yes"}, 1),
            ({"highway": "path"}, None),
        ]
        elements = [
            {
                "type": "way",
                "id": index,
                "tags": tags,
                "geometry": _geometry([(0.0, 0.0), (0.0, 0.001)]),
            }
            for index, (tags, _) in enumerate(cases)
        ]

        roads = build_city._roads(elements)

        self.assertEqual(len(roads), len(cases))
        for road, (tags, expected) in zip(roads, cases):
            with self.subTest(tags=tags):
                self.assertEqual(road.get("t"), expected)

    def test_area_and_indoor_roads_remain_excluded(self):
        for key in ("area", "indoor"):
            with self.subTest(key=key):
                roads = build_city._roads(
                    [
                        {
                            "type": "way",
                            "id": 1,
                            "tags": {"highway": "path", key: "yes", "tunnel": "yes"},
                            "geometry": _geometry([(0.0, 0.0), (0.0, 0.001)]),
                        }
                    ]
                )
                self.assertEqual(roads, [])

    def test_building_height_is_rounded(self):
        buildings = build_city._buildings(
            [
                {
                    "type": "way",
                    "id": 2,
                    "tags": {"building": "house", "height": "7.989999999999999"},
                    "geometry": _closed_geometry(),
                }
            ]
        )

        self.assertEqual(len(buildings), 1)
        self.assertEqual(buildings[0]["h"], 8.0)
        self.assertEqual(buildings[0]["h"], round(buildings[0]["h"], 1))

    def test_old_centre_base_height_and_area_threshold(self):
        tags = {"building": "yes"}
        large = _metric_way(
            1234,
            tags,
            [(-210, 795), (-190, 795), (-190, 805), (-210, 805), (-210, 795)],
        )
        small = _metric_way(
            1235,
            tags,
            [(0, 798), (4, 798), (4, 802), (0, 802), (0, 798)],
        )
        buildings = build_city._buildings([large, small])
        by_id = {item["id"]: item for item in buildings}
        self.assertEqual(
            by_id[1234]["h"],
            round(build_city.parse_height(tags, 1234, 14.3), 1),
        )
        self.assertEqual(
            by_id[1235]["h"], round(build_city.parse_height(tags, 1235), 1)
        )

    def test_excluded_wall_and_castle_are_omitted(self):
        ring = _closed_geometry()
        castle = {
            "type": "relation",
            "id": 1304392,
            "tags": {"building": "castle"},
            "members": [{"type": "way", "role": "outer", "geometry": ring}],
        }
        building = {
            "type": "way",
            "id": 2,
            "tags": {"building": "house"},
            "geometry": ring,
        }
        buildings = build_city._buildings([castle, building])
        self.assertEqual([item["id"] for item in buildings], [2])

        excluded_wall = {
            "type": "way",
            "id": 398919520,
            "tags": {"historic": "citywalls"},
            "geometry": ring,
        }
        retained_wall = {
            "type": "way",
            "id": 3,
            "tags": {"historic": "citywalls"},
            "geometry": _geometry([(0.0, 0.0), (0.0, 0.001)]),
        }
        walls = build_city._walls([excluded_wall, retained_wall])

        self.assertEqual(len(walls), 1)
        self.assertEqual(
            walls[0]["p"],
            build_city._rounded_line(
                build_city._project_geometry(retained_wall["geometry"])
            ),
        )


class WaterTests(unittest.TestCase):
    def test_closed_dock_is_water_and_open_dock_and_lock_are_omitted(self):
        dock = _metric_way(
            1,
            {"waterway": "dock"},
            [(0, 0), (20, 0), (20, 10), (0, 10), (0, 0)],
        )
        open_dock = _metric_way(
            2, {"waterway": "dock"}, [(30, 0), (50, 0), (50, 10)]
        )
        lock = _metric_way(
            build_city.EXCLUDED_LOCK_WAY_ID,
            {"natural": "water"},
            [(100, 0), (120, 0), (120, 10), (100, 10), (100, 0)],
        )
        water = build_city._main_water([dock, open_dock, lock])
        self.assertEqual(len(water), 1)

    def test_canal_stops_before_river(self):
        river = _metric_way(
            10,
            {"natural": "water"},
            [(0, 0), (100, 0), (100, 100), (0, 100), (0, 0)],
        )
        canal = _metric_way(
            11,
            {"waterway": "canal", "name": "Park Canal"},
            [(50, -120), (50, 120)],
        )
        river_water = build_city._main_water([river])
        canals = build_city._canal_water([canal], river_water)
        self.assertEqual(len(canals), 1)
        distance = min(
            build_city._distance_to_ring(point, river_water[0]["p"])
            for point in canals[0]["p"]
        )
        self.assertGreaterEqual(distance, 9.0 - 1e-6)

    def test_joined_bent_canal_has_mitred_corners(self):
        first = _metric_way(
            20,
            {"waterway": "canal", "name": "Park Canal"},
            [(0, 0), (40, 0)],
        )
        second = _metric_way(
            21,
            {"waterway": "canal", "name": "Park Canal"},
            [(40, 30), (40, 0)],
        )
        canals = build_city._canal_water([first, second], [])
        self.assertEqual(len(canals), 1)
        ring = canals[0]["p"]
        self.assertIn([33.0, 7.0], ring)
        self.assertIn([47.0, -7.0], ring)

    def test_straight_canal_has_four_point_fourteen_metre_wide_ring(self):
        canal = _metric_way(
            30,
            {"waterway": "canal", "name": "Park Canal"},
            [(0, 0), (100, 0)],
        )
        canals = build_city._canal_water([canal], [])
        self.assertEqual(len(canals), 1)
        ring = canals[0]["p"]
        self.assertEqual(len(ring), 4)
        self.assertEqual(
            max(point[1] for point in ring) - min(point[1] for point in ring),
            14.0,
        )


class BuildingContainmentTests(unittest.TestCase):
    def test_contained_building_is_omitted_but_roof_is_retained(self):
        larger = _metric_way(
            1,
            {"building": "yes"},
            [(0, 0), (100, 0), (100, 100), (0, 100), (0, 0)],
        )
        smaller = _metric_way(
            2,
            {"building": "house"},
            [(20, 20), (40, 20), (40, 40), (20, 40), (20, 20)],
        )
        roof = _metric_way(
            3,
            {"building": "roof"},
            [(50, 50), (60, 50), (60, 60), (50, 60), (50, 50)],
        )
        buildings = build_city._buildings([larger, smaller, roof])
        self.assertEqual([item["id"] for item in buildings], [1, 3])

    def test_roof_does_not_remove_another_building(self):
        roof = _metric_way(
            4,
            {"building": "roof"},
            [(0, 0), (100, 0), (100, 100), (0, 100), (0, 0)],
        )
        smaller = _metric_way(
            5,
            {"building": "house"},
            [(20, 20), (40, 20), (40, 40), (20, 40), (20, 20)],
        )
        buildings = build_city._buildings([roof, smaller])
        self.assertEqual([item["id"] for item in buildings], [4, 5])

    def test_building_inside_a_hole_is_not_removed(self):
        outer = _metric_geometry(
            [(0, 0), (100, 0), (100, 100), (0, 100), (0, 0)]
        )
        inner = _metric_geometry(
            [(20, 20), (80, 20), (80, 80), (20, 80), (20, 20)]
        )
        larger = {
            "type": "relation",
            "id": 6,
            "tags": {"building": "yes"},
            "members": [
                {"type": "way", "role": "outer", "geometry": outer},
                {"type": "way", "role": "inner", "geometry": inner},
            ],
        }
        smaller = _metric_way(
            7,
            {"building": "house"},
            [(30, 30), (40, 30), (40, 40), (30, 40), (30, 30)],
        )
        buildings = build_city._buildings([larger, smaller])
        self.assertEqual([item["id"] for item in buildings], [6, 7])


class LaneTreeAndWallTests(unittest.TestCase):
    def test_known_lanes_are_marked_under_buildings(self):
        elements = [
            _metric_way(element_id, {"highway": "path"}, [(0, 0), (10, 0)])
            for element_id in sorted(build_city.UNDER_BUILDING_LANE_WAY_IDS)
        ]
        roads = build_city._roads(elements)
        self.assertEqual(len(roads), 4)
        self.assertTrue(all(road.get("t") == 1 for road in roads))

    def test_trees_in_water_or_outside_bounds_are_omitted(self):
        water = [{"p": [[0, 0], [20, 0], [20, 20], [0, 20]]}]
        nodes = [
            _metric_node((10, 10), 1),
            _metric_node((30, 30), 2),
            _metric_node((2000, 0), 3),
        ]
        self.assertEqual(build_city._trees(nodes, water), [[30.0, 30.0]])

    def test_special_wall_outline_becomes_its_middle_line(self):
        wall = _metric_way(
            build_city.CITY_WALL_OUTLINE_WAY_ID,
            {"historic": "citywalls"},
            [(0, 2), (20, 0), (40, 2), (20, 4), (0, 2)],
        )
        walls = build_city._walls([wall])
        self.assertEqual(len(walls), 1)
        line = walls[0]["p"]
        self.assertEqual(len(line), 41)
        self.assertEqual(line[0], [0.0, 2.0])
        self.assertEqual(line[-1], [40.0, 2.0])
        self.assertTrue(all(point[1] == 2.0 for point in line))


class InputSafetyTests(unittest.TestCase):
    def test_empty_input_returns_one_and_preserves_existing_output(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            raw = root / "data" / "raw"
            raw.mkdir(parents=True)
            (raw / "osm-main.json").write_text(
                json.dumps({"elements": []}), encoding="utf-8"
            )
            (raw / "osm-extra.json").write_text(
                json.dumps({"elements": [{"type": "node", "id": 1}]}),
                encoding="utf-8",
            )
            output = root / "data" / "city.json"
            output.write_text("existing output", encoding="utf-8")
            errors = io.StringIO()
            with redirect_stderr(errors):
                status = build_city.main(root)
            self.assertEqual(status, 1)
            self.assertIn("elements", errors.getvalue())
            self.assertEqual(output.read_text(encoding="utf-8"), "existing output")

    def test_invalid_json_returns_one_and_preserves_existing_output(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            raw = root / "data" / "raw"
            raw.mkdir(parents=True)
            (raw / "osm-main.json").write_text("not json", encoding="utf-8")
            (raw / "osm-extra.json").write_text(
                json.dumps({"elements": [{"type": "node", "id": 1}]}),
                encoding="utf-8",
            )
            output = root / "data" / "city.json"
            output.write_text("existing output", encoding="utf-8")
            with redirect_stderr(io.StringIO()):
                status = build_city.main(root)
            self.assertEqual(status, 1)
            self.assertEqual(output.read_text(encoding="utf-8"), "existing output")


if __name__ == "__main__":
    unittest.main()
