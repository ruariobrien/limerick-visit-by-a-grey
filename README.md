# Limerick, a walk for a small grey alien.

Limerick is a browser game. A grey alien lands beside King John's Castle and explores Limerick city on foot, in the rain; 15 sites explain themselves when it comes near, and the locals have something to say. Across the river from the castle it can go into the Curragower for a pint. When it has seen enough, it flies home.

## Start

1. Open Terminal in the project folder.
2. Run `python3 -m http.server 8123 --bind 127.0.0.1`.
3. Open http://127.0.0.1:8123/ in Safari.
4. Press "Land in Limerick".
5. Stop with Control-C.

Opening `index.html` by double-click does not work, because the browser then may not load the city data. If the port is taken, use another number in both places.

## Keys

| Action | Key |
| --- | --- |
| Walk | WASD / arrows |
| Run | Shift |
| Look | Click, then move the mouse |
| V | first / third person |
| M | world view |
| R | castle gate |
| X / E | close / open the history panel |
| F | say hello |
| Enter | go into the pub at its door, or into a historical site |
| L | fly home (press twice) |
| Enter | while flying home: skip the lap of the city |
| N | sound on / off |
| H | hide help |

## In the pub

The Curragower stands on Clancy's Strand at the corner of Reidy Park, between Thomond Bridge and Sarsfield Bridge, across the river from the castle. Walk to its red door and press Enter.

| Action | Key |
| --- | --- |
| Order a pint, then sip it | P |
| Order food, then eat it | O |
| Chat with a regular | F |
| Answer the regular | 1 / 2 / 3 |
| Ask for a song | G |
| Look round | move the mouse |
| Back to the street | Enter |

The session plays three traditional tunes, and the song is "The Wild Rover". The browser makes all the sound itself; there are no sound files. Near the pub the music comes faintly through the door.

## Inside the historical sites

Four sites can be entered: King John's Castle, St Mary's Cathedral, St John's Cathedral and the Hunt Museum. Stand close to one, wait for the hint and press Enter. Inside, F asks the guide, the mouse looks round and Enter goes back out.

## On the streets

Cars, a van, a donkey and cart and a horse and sulky drive on the left. They queue behind the slow ones and stop for the alien. Corners have blue name plates in Irish and English. Lanes that meet a main road have STOP signs, and main roads have 50 km/h signs. The road bridges have a raised footpath with a kerb on each side.

## Flying home

Press L twice. The saucer lifts off, flies one lap of the city (Thomond Bridge, the Shannon, Sarsfield Bridge, O'Connell Street, the Milk Market, St John's, Baal's Bridge, St Mary's and the castle), then climbs to space. The last view is the whole Earth with Ireland towards the camera. The continents on it are drawn by hand and are rough outlines.

## What is real and what is not

Streets, building outlines, the river and parks come from OpenStreetMap. The hills come from height data and are smoothed. The ground within 72 m of the water is kept flat.

The well-known sites have their own models. The smaller churches are built from their real outline with estimated heights and windows. House colours, shopfronts, doors and people are invented. Shop, pub and café names are real: they come from OpenStreetMap and sit on the building they belong to, but the shopfronts under them are invented. The Irish street names also come from OpenStreetMap; streets without an Irish name there show English only. Where the signs stand, and the traffic, are invented. The rooms inside the historical sites give the feel of each building and are not copies of the real interiors; what the guides say is history.

The Curragower is in its real place and its name is real; its front, its room, its menu, its regulars and their talk are invented.

The steps at the city end of Sarsfield Bridge are real: one flight on each side of the bridge. In the game both go down to a landing at the water, because the game's quays are level with the bridge.

It is a game, not a survey. Long buildings on hills lean a little with the ground.

All sounds are made by the browser itself; there are no recordings.

## Folders

| Folder | What is inside |
| --- | --- |
| `src` | the game |
| `data` | the city, sites, heights, shop and street names, the lines of the locals, the talk in the pub and what the guides say |
| `tests` | tests |
| `tools` | the script that made `data/city.json` |
| `vendor` | Three.js 0.188.0 |

## Tests

On a Mac, there is nothing to install. Run these commands:

```sh
for t in tests/*.test.mjs; do /System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc -m $t; done
python3 -m unittest discover -s tests
```

## Credits

- map data © OpenStreetMap contributors, Open Database Licence, https://www.openstreetmap.org/copyright
- Terrain: Copernicus EU-DEM (funded by the European Union), SRTM courtesy of the U.S. Geological Survey, ETOPO1 U.S. NOAA
- Three.js, MIT licence, see `vendor/three/LICENSE`.
