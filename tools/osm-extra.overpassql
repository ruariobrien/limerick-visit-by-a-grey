[out:json][timeout:60];
(way["natural"="coastline"](52.650,-8.650,52.680,-8.600);
way["water"~"dock|basin|harbour"](52.650,-8.650,52.680,-8.600);
way["harbour"](52.650,-8.650,52.680,-8.600);
way["natural"~"wood|grassland|scrub|tree_row"](52.655,-8.640,52.675,-8.610);
way["landuse"~"grass|cemetery|recreation_ground"](52.655,-8.640,52.675,-8.610);
node["natural"="tree"](52.655,-8.640,52.675,-8.610););
out geom;
