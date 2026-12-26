#!/usr/bin/env python3
"""Build the compact city geometry used by the browser game."""

import json
import math
import re
import sys
from pathlib import Path


LAT0 = 52.6697
LON0 = -8.6255
BOUNDS = (-1200, -800, 1250, 1850)
ENDPOINT_TOLERANCE = 0.2

# King John's Castle is a landmark, not a generic building footprint.
CASTLE_BUILDING_RELATION_ID = 1304392
# The full medieval wall circuit is mostly gone and crosses modern streets.
EXCLUDED_CITY_WALLS_WAY_ID = 398919520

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


def _stable_variation(element_id):
    try:
        seed = int(element_id)
    except (TypeError, ValueError):
        seed = sum((index + 1) * ord(char) for index, char in enumerate(str(element_id)))
    # Integer arithmetic makes this repeatable across Python processes.
    fraction = ((seed * 1103515245 + 12345) % 101) / 100.0
    return 0.85 + 0.30 * fraction


def _parse_number(value, pattern):
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return float(value)
    match = pattern.match(str(value))
    if match is None:
        return None
    try:
        return float(match.group(1))
    except ValueError:
        return None


def parse_height(tags, element_id):
    """Return a building height in metres, with deterministic defaults."""
    tags = tags or {}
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
    base = defaults.get(building, 8.5)
    value = base * _stable_variation(element_id)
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


def _buildings(elements):
    result = []
    seen = set()
    used_ids = set()
    for element in elements:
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
            if abs(signed_area(outer)) < 6.0 or not _valid_polygon(outer):
                continue
            if not _inside_bounds(_ring_center(outer)):
                continue
            output_ring = _rounded_ring(outer)
            if len(output_ring) < 3:
                continue
            holes = []
            for inner in assignments[index]:
                if not _valid_polygon(inner):
                    continue
                output_inner = _rounded_ring(inner)
                if len(output_inner) >= 3:
                    holes.append(output_inner)
            item = {
                "id": _unique_ring_id(element_id, used_ids),
                "p": output_ring,
                "h": round(parse_height(tags, element_id), 1),
                "k": building,
            }
            if tags.get("name"):
                item["n"] = tags["name"]
            if holes:
                item["holes"] = holes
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
        if tags.get("natural") != "water":
            continue
        element_id = element.get("id")
        if element_id in seen:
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
            record = _water_record(outer, assignments[index])
            if record is not None:
                result.append(record)
    return result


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


def _trees(elements):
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
        result.append(_rounded_point(point))
    return result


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
    return data.get("elements", [])


def build_city(root=None):
    base = Path(root) if root is not None else Path(__file__).resolve().parent.parent
    main_elements = _load_elements(base / "data" / "raw" / "osm-main.json")
    extra_elements = _load_elements(base / "data" / "raw" / "osm-extra.json")

    water = _main_water(main_elements)
    tidal = _tidal_water(extra_elements)
    water.extend(tidal)
    city = {
        "origin": {"lat": LAT0, "lon": LON0},
        "bounds": list(BOUNDS),
        "attribution": "© OpenStreetMap contributors",
        "buildings": _buildings(main_elements),
        "roads": _roads(main_elements),
        "water": water,
        "greens": _greens((main_elements, extra_elements)),
        "trees": _trees(extra_elements),
        "walls": _walls(main_elements),
    }
    output = base / "data" / "city.json"
    output.parent.mkdir(parents=True, exist_ok=True)
    with output.open("w", encoding="utf-8") as handle:
        handle.write(json.dumps(city, ensure_ascii=False, separators=(",", ":")))
    return city


def main():
    try:
        city = build_city()
    except FileNotFoundError as error:
        print(str(error), file=sys.stderr)
        return 1
    for category in ("buildings", "roads", "water", "greens", "trees", "walls"):
        print("{}: {}".format(category, len(city[category])))
    return 0


if __name__ == "__main__":
    sys.exit(main())
