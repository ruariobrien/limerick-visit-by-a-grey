import importlib.util
import unittest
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


if __name__ == "__main__":
    unittest.main()
