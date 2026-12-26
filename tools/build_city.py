#!/usr/bin/env python3
"""Build the compact city geometry used by the browser game."""

import json
import math
import re
import sys
from bisect import bisect_right
from pathlib import Path


LAT0 = 52.6697
LON0 = -8.6255
BOUNDS = (-1200, -800, 1250, 1850)
ENDPOINT_TOLERANCE = 0.2

# King John's Castle is a landmark, not a generic building footprint.
CASTLE_BUILDING_RELATION_ID = 1304392
# The full medieval wall circuit is mostly gone and crosses modern streets.
EXCLUDED_CITY_WALLS_WAY_ID = 398919520
# This lock is part of the tidal river rather than a separate water shape.
EXCLUDED_LOCK_WAY_ID = 1188464698
# These lanes pass underneath buildings without an OSM tunnel tag.
UNDER_BUILDING_LANE_WAY_IDS = frozenset(
    {398891770, 597661498, 398895101, 805150435}
)
# This city-wall way is a closed outline and needs a centre line instead.
CITY_WALL_OUTLINE_WAY_ID = 400468687

# Landmark heights take precedence over all other height information.
BUILDING_HEIGHT_OVERRIDES = {7374756: 20.0, 87651393: 14.0}
OLD_CENTRE_BOUNDS = (-450.0, 500.0, 100.0, 1250.0)
OLD_CENTRE_BASE_HEIGHT = 14.3
OLD_CENTRE_MIN_AREA = 40.0
OLD_CENTRE_BUILDING_KINDS = frozenset(
    {"yes", "retail", "commercial", "office", "apartments", "house"}
)
RESIDENTIAL_BUILDING_KINDS = frozenset(
    {"house", "terrace", "semidetached_house", "detached"}
)
BUILDING_GRID_CELL_SIZE = 50.0
CANAL_HALF_WIDTH = 7.0
CANAL_CLEARANCE = 16.0
CANAL_SAMPLE_STEP = 1.0
WALL_CENTRE_LINE_POINT_COUNT = 41

_NUMBER = r"[+-]?(?:\d+(?:\.\d*)?|\.\d+)"
_HEIGHT_RE = re.compile(
    r"^\s*(" + _NUMBER + r")\s*(?:m|metre|metres|meter|meters)?\s*$",
    re.IGNORECASE,
)
_LEVELS_RE = re.compile(r"^\s*(" + _NUMBER + r")\s*$")


def project(lat, lon):
    """Project latitude/longitude to east/south metres from the castle."""
    x = (float(lon) - LON0) * 111320.0 * math.cos(math.radians(LAT0))
    z = -(float(lat) - LAT0) * 111270.0
    return x, z


def _stable_variation(element_id, building=None):
    try:
        seed = int(element_id)
    except (TypeError, ValueError):
        seed = sum((index + 1) * ord(char) for index, char in enumerate(str(element_id)))
    # Integer arithmetic makes this repeatable across Python processes.
    fraction = ((seed * 1103515245 + 12345) % 101) / 100.0
    if building in RESIDENTIAL_BUILDING_KINDS:
        return 0.96 + 0.08 * fraction
    return 0.85 + 0.30 * fraction


def _parse_number(value, pattern):
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        try:
            number = float(value)
        except (TypeError, ValueError, OverflowError):
            return None
        return number if math.isfinite(number) else None
    match = pattern.match(str(value))
    if match is None:
        return None
    try:
        number = float(match.group(1))
    except ValueError:
        return None
    return number if math.isfinite(number) else None


def parse_height(tags, element_id, base_height=None):
    """Return a building height in metres, with deterministic defaults."""
    tags = tags or {}
    override = BUILDING_HEIGHT_OVERRIDES.get(element_id)
    if override is None:
        try:
            override = BUILDING_HEIGHT_OVERRIDES.get(int(element_id))
        except (TypeError, ValueError):
            pass
    if override is not None:
        return override

    height = _parse_number(tags.get("height"), _HEIGHT_RE)
    if height is not None:
        return max(2.5, min(60.0, height))

    levels = _parse_number(tags.get("building:levels"), _LEVELS_RE)
    if levels is not None:
        return max(2.5, min(60.0, levels * 3.2 + 1.5))

    building = tags.get("building")
    defaults = {
        "house": 7.0,
        "detached": 7.0,
        "semidetached_house": 7.0,
        "terrace": 7.0,
        "bungalow": 7.0,
        "church": 14.0,
        "cathedral": 14.0,
        "garage": 3.0,
        "garages": 3.0,
        "shed": 3.0,
        "hut": 3.0,
        "roof": 3.0,
        "apartments": 14.0,
        "retail": 11.0,
        "commercial": 11.0,
        "office": 11.0,
        "hotel": 11.0,
        "industrial": 8.0,
        "warehouse": 8.0,
    }
    base = defaults.get(building, 8.5) if base_height is None else base_height
    value = base * _stable_variation(element_id, building)
    return max(2.5, min(60.0, value))


def _points(line):
    """Make a clean list of numeric points without changing line order."""
    if line is None:
        return []
    result = []
    for point in line:
        if point is None:
            continue
        try:
            if len(point) < 2:
                continue
            value = (float(point[0]), float(point[1]))
        except (TypeError, ValueError, IndexError, KeyError):
            continue
        if not result or value != result[-1]:
            result.append(value)
    return result


def _near(first, second):
    return math.hypot(first[0] - second[0], first[1] - second[1]) <= ENDPOINT_TOLERANCE


def _closed(line):
    return len(line) >= 2 and _near(line[0], line[-1])


def _ring_without_closure(line):
    ring = list(line)
    if len(ring) > 1 and _near(ring[0], ring[-1]):
        ring.pop()
    if len(ring) > 1 and ring[0] == ring[-1]:
        ring.pop()
    return ring


def _connect(chain, line):
    """Connect two lines at either end, reversing line when necessary."""
    if _near(chain[-1], line[0]):
        return _points(chain + line[1:])
    if _near(chain[-1], line[-1]):
        return _points(chain + list(reversed(line))[1:])
    if _near(line[-1], chain[0]):
        return _points(line[:-1] + chain)
    if _near(line[0], chain[0]):
        return _points(list(reversed(line))[:-1] + chain)
    return None


def _extend_chain(chain, pending):
    for index, candidate in enumerate(pending):
        # A closed line is a separate ring, not a segment to splice in.
        if _closed(candidate):
            continue
        connected = _connect(chain, candidate)
        if connected is not None:
            pending.pop(index)
            return connected, True
    return chain, False


def _append_closed_ring(chain, rings):
    if not _closed(chain):
        return
    ring = _ring_without_closure(chain)
    if len(ring) >= 3:
        rings.append(ring)


def stitch_rings(lines):
    """Join line segments into closed rings, ignoring unclosed chains."""
    pending = []
    for line in lines:
        points = _points(line)
        if len(points) >= 2:
            pending.append(points)

    rings = []
    while pending:
        chain = pending.pop(0)
        if _closed(chain):
            _append_closed_ring(chain, rings)
            continue
        while not _closed(chain):
            chain, extended = _extend_chain(chain, pending)
            if not extended:
                break
        _append_closed_ring(chain, rings)
    return rings


def _join_open_lines(lines):
    """Join open lines as far as possible without requiring closure."""
    pending = []
    for line in lines:
        points = _points(line)
        if len(points) >= 2 and not _closed(points):
            pending.append(points)
    chains = []
    while pending:
        chain = pending.pop(0)
        while not _closed(chain):
            chain, extended = _extend_chain(chain, pending)
            if not extended:
                break
        chains.append(chain)
    return chains


def signed_area(ring):
    """Return the signed shoelace area of a ring."""
    if not ring or len(ring) < 3:
        return 0.0
    area = 0.0
    for index, point in enumerate(ring):
        following = ring[(index + 1) % len(ring)]
        area += point[0] * following[1] - following[0] * point[1]
    return area / 2.0


def _intersection(first, second, axis, value):
    if axis == 0:
        denominator = second[0] - first[0]
        if denominator == 0:
            return (value, first[1])
        fraction = (value - first[0]) / denominator
        return value, first[1] + fraction * (second[1] - first[1])
    denominator = second[1] - first[1]
    if denominator == 0:
        return first[0], value
    fraction = (value - first[1]) / denominator
    return first[0] + fraction * (second[0] - first[0]), value


def _deduplicate_points(points):
    result = []
    for point in points:
        value = (float(point[0]), float(point[1]))
        if not result or value != result[-1]:
            result.append(value)
    if len(result) > 1 and result[0] == result[-1]:
        result.pop()
    return result


def clip_ring(ring, xmin, zmin, xmax, zmax):
    """Clip a polygon ring with Sutherland-Hodgman boundary clipping."""
    points = _points(ring)
    if len(points) > 1 and points[0] == points[-1]:
        points.pop()
    if len(points) < 3:
        return []

    boundaries = (
        (0, xmin, True),
        (0, xmax, False),
        (1, zmin, True),
        (1, zmax, False),
    )
    for axis, value, keep_greater in boundaries:
        if not points:
            return []
        clipped = []
        previous = points[-1]
        previous_inside = (
            previous[axis] >= value if keep_greater else previous[axis] <= value
        )
        for current in points:
            current_inside = (
                current[axis] >= value if keep_greater else current[axis] <= value
            )
            if current_inside:
                if not previous_inside:
                    clipped.append(_intersection(previous, current, axis, value))
                clipped.append(current)
            elif previous_inside:
                clipped.append(_intersection(previous, current, axis, value))
            previous = current
            previous_inside = current_inside
        points = _deduplicate_points(clipped)

    if len(points) < 3 or abs(signed_area(points)) < 1e-9:
        return []
    return points


def _project_geometry(geometry):
    if not geometry:
        return []
    points = []
    for entry in geometry:
        if not isinstance(entry, dict):
            continue
        lat = entry.get("lat")
        lon = entry.get("lon")
        if lat is None or lon is None:
            continue
        try:
            points.append(project(lat, lon))
        except (TypeError, ValueError):
            continue
    return _points(points)


def _round_coordinate(value):
    result = round(float(value), 1)
    if result == 0:
        return 0.0
    return result


def _rounded_point(point):
    return [_round_coordinate(point[0]), _round_coordinate(point[1])]


def _rounded_ring(ring):
    result = []
    for point in ring:
        value = _rounded_point(point)
        if not result or value != result[-1]:
            result.append(value)
    if len(result) > 1 and result[0] == result[-1]:
        result.pop()
    return result


def _rounded_line(points):
    return [_rounded_point(point) for point in points]


def _inside_bounds(point, bounds=BOUNDS):
    xmin, zmin, xmax, zmax = bounds
    return xmin <= point[0] <= xmax and zmin <= point[1] <= zmax


def _ring_center(ring):
    if not ring:
        return None
    return (
        sum(point[0] for point in ring) / len(ring),
        sum(point[1] for point in ring) / len(ring),
    )


def _point_on_segment(point, first, second):
    x, z = point
    x1, z1 = first
    x2, z2 = second
    cross = (x - x1) * (z2 - z1) - (z - z1) * (x2 - x1)
    if abs(cross) > 1e-7:
        return False
    return (
        min(x1, x2) - 1e-7 <= x <= max(x1, x2) + 1e-7
        and min(z1, z2) - 1e-7 <= z <= max(z1, z2) + 1e-7
    )


def _point_in_ring(point, ring):
    if len(ring) < 3:
        return False
    x, z = point
    inside = False
    for index, first in enumerate(ring):
        second = ring[(index + 1) % len(ring)]
        if _point_on_segment(point, first, second):
            return True
        x1, z1 = first
        x2, z2 = second
        if (z1 > z) != (z2 > z):
            crossing_x = x1 + (z - z1) * (x2 - x1) / (z2 - z1)
            if x < crossing_x:
                inside = not inside
    return inside


def _point_segment_distance(point, first, second):
    dx = second[0] - first[0]
    dz = second[1] - first[1]
    length_squared = dx * dx + dz * dz
    if length_squared == 0:
        return math.hypot(point[0] - first[0], point[1] - first[1])
    fraction = (
        (point[0] - first[0]) * dx + (point[1] - first[1]) * dz
    ) / length_squared
    fraction = max(0.0, min(1.0, fraction))
    nearest = (first[0] + fraction * dx, first[1] + fraction * dz)
    return math.hypot(point[0] - nearest[0], point[1] - nearest[1])


def _distance_to_ring(point, ring):
    points = list(ring or [])
    if len(points) > 1 and points[0] == points[-1]:
        points.pop()
    if len(points) < 2:
        return math.inf
    distance = math.inf
    for index, first in enumerate(points):
        second = points[(index + 1) % len(points)]
        distance = min(distance, _point_segment_distance(point, first, second))
    return distance


def _line_cumulative(points):
    cumulative = [0.0]
    for first, second in zip(points, points[1:]):
        cumulative.append(cumulative[-1] + math.hypot(
            second[0] - first[0], second[1] - first[1]
        ))
    return cumulative


def _point_at_distance(points, cumulative, distance):
    if len(points) < 2:
        return points[0] if points else None
    index = bisect_right(cumulative, distance) - 1
    index = max(0, min(index, len(points) - 2))
    first = points[index]
    second = points[index + 1]
    length = cumulative[index + 1] - cumulative[index]
    if length <= 0:
        return second
    fraction = (distance - cumulative[index]) / length
    fraction = max(0.0, min(1.0, fraction))
    return (
        first[0] + fraction * (second[0] - first[0]),
        first[1] + fraction * (second[1] - first[1]),
    )


def _sample_line(points, step=CANAL_SAMPLE_STEP):
    """Sample at regular intervals while retaining every original vertex."""
    points = _points(points)
    if len(points) < 2:
        return points
    cumulative = _line_cumulative(points)
    total = cumulative[-1]
    if total <= 0:
        return [points[0]]
    positions = [0.0]
    position = step
    while position < total - 1e-9:
        positions.append(position)
        position += step
    positions.extend(cumulative[1:])
    positions.sort()
    unique_positions = []
    for position in positions:
        if not unique_positions or abs(position - unique_positions[-1]) > 1e-9:
            unique_positions.append(position)
    return [
        _point_at_distance(points, cumulative, position)
        for position in unique_positions
    ]


def _offset_side(points, distance, side):
    """Offset one side of a polyline, using a limited mitre at bends."""
    normals = []
    for first, second in zip(points, points[1:]):
        dx = second[0] - first[0]
        dz = second[1] - first[1]
        length = math.hypot(dx, dz)
        if length == 0:
            continue
        normals.append((-side * dz / length, side * dx / length))
    if not normals:
        return []
    result = [
        (
            points[0][0] + normals[0][0] * distance,
            points[0][1] + normals[0][1] * distance,
        )
    ]
    for index in range(1, len(points) - 1):
        previous = normals[index - 1]
        following = normals[index]
        denominator = 1.0 + previous[0] * following[0] + previous[1] * following[1]
        mitre = None
        if denominator > 1e-9:
            scale = distance / denominator
            candidate = (
                points[index][0] + (previous[0] + following[0]) * scale,
                points[index][1] + (previous[1] + following[1]) * scale,
            )
            if math.hypot(candidate[0] - points[index][0], candidate[1] - points[index][1]) <= 2.0 * distance + 1e-9:
                mitre = candidate
        if mitre is not None:
            result.append(mitre)
        else:
            result.extend(
                [
                    (
                        points[index][0] + previous[0] * distance,
                        points[index][1] + previous[1] * distance,
                    ),
                    (
                        points[index][0] + following[0] * distance,
                        points[index][1] + following[1] * distance,
                    ),
                ]
            )
    result.append(
        (
            points[-1][0] + normals[-1][0] * distance,
            points[-1][1] + normals[-1][1] * distance,
        )
    )
    return _points(result)


def _offset_line(points, half_width=CANAL_HALF_WIDTH):
    """Make a square-ended ring around an open polyline."""
    points = _points(points)
    if len(points) < 2:
        return []
    left = _offset_side(points, half_width, 1)
    right = _offset_side(points, half_width, -1)
    return _points(left + list(reversed(right)))


def _ring_inside(inner, outer):
    return bool(inner) and all(_point_in_ring(point, outer) for point in inner)


def _valid_polygon(ring):
    return len(ring) >= 3 and abs(signed_area(ring)) > 1e-8


def _relation_rings(element):
    outer_lines = []
    inner_lines = []
    for member in element.get("members") or []:
        if not isinstance(member, dict) or member.get("type") != "way":
            continue
        role = member.get("role")
        if role not in ("outer", "inner"):
            continue
        line = _project_geometry(member.get("geometry"))
        if len(line) >= 2:
            if role == "outer":
                outer_lines.append(line)
            else:
                inner_lines.append(line)
    return stitch_rings(outer_lines), stitch_rings(inner_lines)


def _assign_holes(outer_rings, inner_rings):
    assignments = [[] for unused in outer_rings]
    for inner in inner_rings:
        candidates = []
        for index, outer in enumerate(outer_rings):
            if _ring_inside(inner, outer):
                candidates.append(index)
        if candidates:
            # Nested outers: the smallest containing outer owns the hole.
            index = min(candidates, key=lambda item: abs(signed_area(outer_rings[item])))
            assignments[index].append(inner)
    return assignments


def _unique_ring_id(element_id, used_ids):
    if element_id not in used_ids:
        used_ids.add(element_id)
        return element_id
    # A relation can have multiple outer rings. Keep ids unique in the output.
    try:
        candidate = -abs(int(element_id)) - len(used_ids) - 1
    except (TypeError, ValueError):
        candidate = "{}:{}".format(element_id, len(used_ids))
    while candidate in used_ids:
        candidate = "{}:{}".format(candidate, len(used_ids))
    used_ids.add(candidate)
    return candidate


def _building_box(ring):
    xs = [point[0] for point in ring]
    zs = [point[1] for point in ring]
    return min(xs), min(zs), max(xs), max(zs)


def _box_cells(box):
    xmin, zmin, xmax, zmax = box
    cell_size = BUILDING_GRID_CELL_SIZE
    return [
        (x_cell, z_cell)
        for x_cell in range(
            math.floor(xmin / cell_size), math.floor(xmax / cell_size) + 1
        )
        for z_cell in range(
            math.floor(zmin / cell_size), math.floor(zmax / cell_size) + 1
        )
    ]


def _boxes_overlap(first, second):
    return (
        first[0] <= second[2]
        and second[0] <= first[2]
        and first[1] <= second[3]
        and second[1] <= first[3]
    )


def _building_is_inside(inner, larger):
    if not inner:
        return False
    for point in inner:
        if not _point_in_ring(point, larger["outer"]):
            return False
        if any(_point_in_ring(point, hole) for hole in larger["holes"]):
            return False
    return True


def _contained_building_indexes(candidates):
    """Find contained buildings using a 50 m bounding-box grid."""
    grid = {}
    for index, candidate in enumerate(candidates):
        if candidate["building"] == "roof":
            continue
        for cell in _box_cells(candidate["box"]):
            grid.setdefault(cell, []).append(index)

    removed = set()
    compared = set()
    for indices in grid.values():
        for position, first_index in enumerate(indices):
            for second_index in indices[position + 1 :]:
                pair = tuple(sorted((first_index, second_index)))
                if pair in compared:
                    continue
                compared.add(pair)
                first = candidates[first_index]
                second = candidates[second_index]
                if first["source"] == second["source"]:
                    continue
                if not _boxes_overlap(first["box"], second["box"]):
                    continue
                if first["area"] > second["area"]:
                    larger_index, smaller_index = first_index, second_index
                elif second["area"] > first["area"]:
                    larger_index, smaller_index = second_index, first_index
                else:
                    continue
                if _building_is_inside(
                    candidates[smaller_index]["outer"], candidates[larger_index]
                ):
                    removed.add(smaller_index)
    return removed


def _building_candidates(elements):
    candidates = []
    seen = set()
    for source, element in enumerate(elements):
        if not isinstance(element, dict) or element.get("type") not in ("way", "relation"):
            continue
        tags = element.get("tags") or {}
        building = tags.get("building")
        if building is None or building == "no":
            continue
        element_id = element.get("id")
        if element_id in seen:
            continue
        if (
            element.get("type") == "relation"
            and element_id == CASTLE_BUILDING_RELATION_ID
        ):
            continue
        seen.add(element_id)

        if element.get("type") == "way":
            outer_rings = stitch_rings([_project_geometry(element.get("geometry"))])
            inner_rings = []
        else:
            outer_rings, inner_rings = _relation_rings(element)
        if not outer_rings:
            continue
        assignments = _assign_holes(outer_rings, inner_rings)
        for index, outer in enumerate(outer_rings):
            area = abs(signed_area(outer))
            if area < 6.0 or not _valid_polygon(outer):
                continue
            center = _ring_center(outer)
            if not _inside_bounds(center):
                continue
            output_ring = _rounded_ring(outer)
            if len(output_ring) < 3:
                continue
            raw_holes = []
            output_holes = []
            for inner in assignments[index]:
                if not _valid_polygon(inner):
                    continue
                raw_holes.append(inner)
                output_inner = _rounded_ring(inner)
                if len(output_inner) >= 3:
                    output_holes.append(output_inner)
            candidates.append(
                {
                    "source": source,
                    "element_id": element_id,
                    "tags": tags,
                    "building": building,
                    "outer": outer,
                    "holes": raw_holes,
                    "output_ring": output_ring,
                    "output_holes": output_holes,
                    "area": area,
                    "center": center,
                    "box": _building_box(outer),
                }
            )
    return candidates


def _old_centre_base_height(candidate):
    tags = candidate["tags"]
    if tags.get("building") not in OLD_CENTRE_BUILDING_KINDS:
        return None
    if _parse_number(tags.get("height"), _HEIGHT_RE) is not None:
        return None
    if _parse_number(tags.get("building:levels"), _LEVELS_RE) is not None:
        return None
    if candidate["area"] < OLD_CENTRE_MIN_AREA - 1e-9:
        return None
    xmin, zmin, xmax, zmax = OLD_CENTRE_BOUNDS
    x, z = candidate["center"]
    if (
        xmin - 1e-9 <= x <= xmax + 1e-9
        and zmin - 1e-9 <= z <= zmax + 1e-9
    ):
        return OLD_CENTRE_BASE_HEIGHT
    return None


def _buildings(elements):
    candidates = _building_candidates(elements)
    removed = _contained_building_indexes(candidates)
    result = []
    used_ids = set()
    for index, candidate in enumerate(candidates):
        if index in removed:
            continue
        tags = candidate["tags"]
        element_id = candidate["element_id"]
        item = {
            "id": _unique_ring_id(element_id, used_ids),
            "p": candidate["output_ring"],
            "h": round(
                parse_height(
                    tags, element_id, _old_centre_base_height(candidate)
                ),
                1,
            ),
            "k": candidate["building"],
        }
        if tags.get("name"):
            item["n"] = tags["name"]
        if candidate["output_holes"]:
            item["holes"] = candidate["output_holes"]
        result.append(item)
    return result


_ROAD_WIDTHS = {
    "secondary": 10,
    "secondary_link": 10,
    "tertiary": 8.5,
    "tertiary_link": 8.5,
    "residential": 7,
    "unclassified": 7,
    "service": 4.5,
    "pedestrian": 6,
    "cycleway": 2.5,
    "footway": 2.2,
    "path": 2.2,
    "steps": 2.2,
}


def _roads(elements):
    result = []
    seen = set()
    for element in elements:
        if not isinstance(element, dict) or element.get("type") != "way":
            continue
        tags = element.get("tags") or {}
        highway = tags.get("highway")
        if highway is None or highway in ("corridor", "proposed", "construction"):
            continue
        if any(tags.get(key) == "yes" for key in ("area", "indoor")):
            continue
        element_id = element.get("id")
        if element_id in seen:
            continue
        seen.add(element_id)
        points = _project_geometry(element.get("geometry"))
        if len(points) < 2 or not any(_inside_bounds(point) for point in points):
            continue
        if len(points) < 2:
            continue
        item = {
            "p": _rounded_line(points),
            "w": _ROAD_WIDTHS.get(highway, 4),
            "k": highway,
        }
        if tags.get("name"):
            item["n"] = tags["name"]
        if "bridge" in tags and tags.get("bridge") != "no":
            item["b"] = 1
        if ("tunnel" in tags and tags.get("tunnel") != "no") or tags.get(
            "covered"
        ) == "yes":
            item["t"] = 1
        if element_id in UNDER_BUILDING_LANE_WAY_IDS:
            item["t"] = 1
        result.append(item)
    return result


def _water_record(outer, holes):
    clipped_outer = clip_ring(outer, *BOUNDS)
    if not _valid_polygon(clipped_outer):
        return None
    output_outer = _rounded_ring(clipped_outer)
    if len(output_outer) < 3:
        return None
    output_holes = []
    for hole in holes:
        clipped_hole = clip_ring(hole, *BOUNDS)
        if not _valid_polygon(clipped_hole) or not _ring_inside(clipped_hole, clipped_outer):
            continue
        output_hole = _rounded_ring(clipped_hole)
        if len(output_hole) >= 3:
            output_holes.append(output_hole)
    record = {"p": output_outer}
    if output_holes:
        record["holes"] = output_holes
    return record


def _main_water(elements):
    result = []
    seen = set()
    for element in elements:
        if not isinstance(element, dict) or element.get("type") not in ("way", "relation"):
            continue
        tags = element.get("tags") or {}
        is_dock = element.get("type") == "way" and tags.get("waterway") == "dock"
        if tags.get("natural") != "water" and not is_dock:
            continue
        element_id = element.get("id")
        if element_id == EXCLUDED_LOCK_WAY_ID or element_id in seen:
            continue
        seen.add(element_id)
        if element.get("type") == "way":
            projected = _project_geometry(element.get("geometry"))
            if is_dock and not _closed(projected):
                continue
            outer_rings = stitch_rings([projected])
            inner_rings = []
        else:
            outer_rings, inner_rings = _relation_rings(element)
        if not outer_rings:
            continue
        assignments = _assign_holes(outer_rings, inner_rings)
        for index, outer in enumerate(outer_rings):
            record = _water_record(outer, assignments[index])
            if record is not None:
                result.append(record)
    return result


def _water_rings(records):
    for record in records or []:
        if isinstance(record, dict):
            rings = [record.get("p") or []]
            rings.extend(record.get("holes") or [])
        else:
            rings = [record]
        for ring in rings:
            if ring:
                yield ring


def _point_in_water(point, records):
    for record in records or []:
        if isinstance(record, dict):
            outer = record.get("p") or []
            holes = record.get("holes") or []
        else:
            outer = record or []
            holes = []
        if _point_in_ring(point, outer) and not any(
            _point_in_ring(point, hole) for hole in holes
        ):
            return True
    return False


def _canal_point_is_clear(point, other_water):
    if _point_in_water(point, other_water):
        return False
    return all(
        _distance_to_ring(point, ring) >= CANAL_CLEARANCE - 1e-9
        for ring in _water_rings(other_water)
    )


def _longest_clear_run(points, other_water):
    runs = []
    current = []
    for point in _sample_line(points):
        if _canal_point_is_clear(point, other_water):
            current.append(point)
        elif current:
            runs.append(current)
            current = []
    if current:
        runs.append(current)
    if not runs:
        return []
    return max(
        runs,
        key=lambda run: (
            _line_cumulative(run)[-1] if len(run) > 1 else 0.0,
            len(run),
        ),
    )


def _tidal_water(elements):
    open_lines = []
    islands = []
    seen = set()
    for element in elements:
        if not isinstance(element, dict) or element.get("type") != "way":
            continue
        tags = element.get("tags") or {}
        if tags.get("natural") != "coastline":
            continue
        element_id = element.get("id")
        if element_id in seen:
            continue
        seen.add(element_id)
        points = _project_geometry(element.get("geometry"))
        if len(points) < 2:
            continue
        if _closed(points):
            island = _ring_without_closure(points)
            if _valid_polygon(island):
                islands.append(island)
        else:
            open_lines.append(points)

    chains = _join_open_lines(open_lines)
    if not chains:
        return []
    # The source coastline is one chain; if damaged input leaves fragments,
    # retain the longest fragment rather than emitting unrelated polygons.
    chain = max(chains, key=len)
    if _closed(chain):
        chain = _ring_without_closure(chain)
    else:
        chain = chain + [chain[0]]
    record = _water_record(chain, islands)
    return [record] if record is not None else []


def _canal_chains(elements):
    lines = []
    seen = set()
    for element in elements:
        if not isinstance(element, dict) or element.get("type") != "way":
            continue
        tags = element.get("tags") or {}
        if tags.get("waterway") != "canal" or tags.get("name") != "Park Canal":
            continue
        element_id = element.get("id")
        if element_id == EXCLUDED_LOCK_WAY_ID or element_id in seen:
            continue
        seen.add(element_id)
        points = _project_geometry(element.get("geometry"))
        if len(points) >= 2 and not _closed(points):
            lines.append(points)
    return _join_open_lines(lines)


def _simplify_canal_line(points):
    """Keep endpoints and samples that deviate from their neighbours' line."""
    points = _points(points)
    if len(points) <= 2:
        return points
    simplified = [points[0]]
    for index in range(1, len(points) - 1):
        if _point_segment_distance(
            points[index], points[index - 1], points[index + 1]
        ) > 0.01:
            simplified.append(points[index])
    simplified.append(points[-1])
    return simplified


def _canal_water(elements, other_water):
    result = []
    water = list(other_water or [])
    for chain in _canal_chains(elements):
        clear_line = _longest_clear_run(chain, water)
        if len(clear_line) < 2:
            continue
        record = _water_record(
            _offset_line(_simplify_canal_line(clear_line)), []
        )
        if record is None:
            continue
        result.append(record)
        # Later canals must also keep clear of an accepted canal.
        water.append(record)
    return result


def _green_kind(tags):
    if tags.get("leisure") == "park":
        return "park"
    if tags.get("landuse") in ("grass", "cemetery", "recreation_ground"):
        return tags["landuse"]
    if tags.get("natural") in ("wood", "scrub", "grassland"):
        return tags["natural"]
    return None


def _greens(file_groups):
    result = []
    seen = set()
    for elements in file_groups:
        for element in elements:
            if not isinstance(element, dict) or element.get("type") != "way":
                continue
            tags = element.get("tags") or {}
            kind = _green_kind(tags)
            if kind is None:
                continue
            element_id = element.get("id")
            if element_id in seen:
                continue
            seen.add(element_id)
            rings = stitch_rings([_project_geometry(element.get("geometry"))])
            for ring in rings:
                if not _valid_polygon(ring):
                    continue
                output_ring = _rounded_ring(ring)
                if len(output_ring) >= 3:
                    result.append({"p": output_ring, "k": kind})
    return result


def _trees(elements, water=None):
    result = []
    seen = set()
    for element in elements:
        if not isinstance(element, dict) or element.get("type") != "node":
            continue
        tags = element.get("tags") or {}
        if tags.get("natural") != "tree":
            continue
        element_id = element.get("id")
        if element_id in seen:
            continue
        seen.add(element_id)
        lat = element.get("lat")
        lon = element.get("lon")
        if lat is None or lon is None:
            continue
        try:
            point = project(lat, lon)
        except (TypeError, ValueError):
            continue
        if not _inside_bounds(point) or _point_in_water(point, water):
            continue
        result.append(_rounded_point(point))
    return result


def _resample_line(points, count):
    points = _points(points)
    if not points:
        return []
    if len(points) == 1:
        return [points[0] for unused in range(count)]
    cumulative = _line_cumulative(points)
    total = cumulative[-1]
    if total <= 0:
        return [points[0] for unused in range(count)]
    return [
        _point_at_distance(points, cumulative, total * index / (count - 1))
        for index in range(count)
    ]


def _wall_centre_line(points):
    """Replace a closed wall outline by averages of its two resampled sides."""
    outline = _ring_without_closure(_points(points))
    if len(outline) < 3:
        return []
    farthest = None
    for first_index in range(len(outline)):
        for second_index in range(first_index + 1, len(outline)):
            first = outline[first_index]
            second = outline[second_index]
            distance = math.hypot(first[0] - second[0], first[1] - second[1])
            if farthest is None or distance > farthest[0]:
                farthest = (distance, first_index, second_index)
    if farthest is None:
        return []
    unused_distance, first_index, second_index = farthest

    first_side = []
    index = first_index
    while True:
        first_side.append(outline[index])
        if index == second_index:
            break
        index = (index + 1) % len(outline)
    second_side = []
    index = second_index
    while True:
        second_side.append(outline[index])
        if index == first_index:
            break
        index = (index + 1) % len(outline)
    second_side.reverse()

    first_side = _resample_line(first_side, WALL_CENTRE_LINE_POINT_COUNT)
    second_side = _resample_line(second_side, WALL_CENTRE_LINE_POINT_COUNT)
    return [
        (
            (first[0] + second[0]) / 2.0,
            (first[1] + second[1]) / 2.0,
        )
        for first, second in zip(first_side, second_side)
    ]


def _walls(elements):
    result = []
    seen = set()
    for element in elements:
        if not isinstance(element, dict) or element.get("type") != "way":
            continue
        tags = element.get("tags") or {}
        if tags.get("historic") != "citywalls":
            continue
        element_id = element.get("id")
        if element_id == EXCLUDED_CITY_WALLS_WAY_ID:
            continue
        if element_id in seen:
            continue
        seen.add(element_id)
        points = _project_geometry(element.get("geometry"))
        if element_id == CITY_WALL_OUTLINE_WAY_ID:
            points = _wall_centre_line(points)
        if len(points) >= 2:
            # Unlike polygon rings, closed wall lines retain their last point.
            result.append({"p": _rounded_line(points)})
    return result


def _load_elements(path):
    if not path.is_file():
        raise FileNotFoundError("Missing input file: {}".format(path))
    try:
        with path.open("r", encoding="utf-8") as handle:
            data = json.load(handle)
    except FileNotFoundError:
        raise FileNotFoundError("Missing input file: {}".format(path))
    except (json.JSONDecodeError, UnicodeDecodeError) as error:
        raise ValueError("Invalid JSON in input file {}: {}".format(path, error))
    if not isinstance(data, dict):
        raise ValueError("Invalid input file {}: expected a JSON object".format(path))
    elements = data.get("elements")
    if not isinstance(elements, list) or not elements:
        raise ValueError(
            "Invalid input file {}: expected a non-empty elements list".format(path)
        )
    for element in elements:
        if not isinstance(element, dict):
            raise ValueError(
                "Invalid input file {}: elements must be objects".format(path)
            )
        for key, expected_type in (
            ("tags", dict),
            ("geometry", list),
            ("members", list),
        ):
            value = element.get(key)
            if value is not None and not isinstance(value, expected_type):
                raise ValueError(
                    "Invalid input file {}: element {} must be {}".format(
                        path, key, expected_type.__name__
                    )
                )
    return elements


def build_city(root=None):
    base = Path(root) if root is not None else Path(__file__).resolve().parent.parent
    try:
        main_elements = _load_elements(base / "data" / "raw" / "osm-main.json")
        extra_elements = _load_elements(base / "data" / "raw" / "osm-extra.json")
    except (FileNotFoundError, ValueError) as error:
        print(str(error), file=sys.stderr)
        return 1

    water = _main_water(main_elements)
    tidal = _tidal_water(extra_elements)
    water.extend(tidal)
    water.extend(_canal_water(main_elements, water))
    city = {
        "origin": {"lat": LAT0, "lon": LON0},
        "bounds": list(BOUNDS),
        "attribution": "© OpenStreetMap contributors",
        "buildings": _buildings(main_elements),
        "roads": _roads(main_elements),
        "water": water,
        "greens": _greens((main_elements, extra_elements)),
        "trees": _trees(extra_elements, water),
        "walls": _walls(main_elements),
    }
    output = base / "data" / "city.json"
    output.parent.mkdir(parents=True, exist_ok=True)
    with output.open("w", encoding="utf-8") as handle:
        handle.write(json.dumps(city, ensure_ascii=False, separators=(",", ":")))
    return city


def main(root=None):
    city = build_city(root)
    if city == 1:
        return 1
    for category in ("buildings", "roads", "water", "greens", "trees", "walls"):
        print("{}: {}".format(category, len(city[category])))
    return 0


if __name__ == "__main__":
    sys.exit(main())
