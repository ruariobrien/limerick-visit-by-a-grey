# Limerick: a visit by a Grey

**Code: Mistral AI (a model running locally on a Mac) · Team lead: Claude Opus 5.6 · Later chapter: Claude Fable 5.2 · Direction and complaints: a human from Limerick**

A small grey alien crosses the galaxy, picks one city on Earth, and lands in Limerick. In the rain. On purpose.

This is a browser game. You are the alien. You park the saucer beside King John's Castle, walk the real streets of Limerick, get told the history by buildings and the weather by locals, go for a pint, and fly home with opinions.

![The alien in front of King John's Castle, tricolour flying](docs/screenshots/castle.jpg)

> *Alien field note: "Excellent landing pad. The locals built walls around it for me."*

## Who made this (no humans typed the code)

The game was **coded by a Mistral AI model running locally on a Mac, guided by Claude Opus 5.6** as team lead. Opus planned each task, Mistral wrote the code, and Opus reviewed, tested and sent it back when it was not good enough, across 33 tasks: the city, the hills, the castle, the alien, the locals, the sounds.

The later chapter (the pub, the traffic, the street signs, the insides of the historical sites and the flight home) was added by Claude Fable 5.2, working directly.

GitHub's contributor list on this page shows Claude and not Mistral. That is only because the list is built from account names attached to commits, and the local Mistral model has no GitHub account. Mistral wrote most of the code.

A human from Limerick supplied the direction, the local knowledge and the complaints. Typical review comments: "flag at castle is not irish flag", "the bridges have side walks", and "we need a donkey".

## What a Grey gets up to in Limerick

### Goes for a pint

The Curragower is on Clancy's Strand, across the river from the castle, where it is in real life. The alien stands on a crate, because the bar was built for taller species. It can order a pint and food, talk back and forth with the regulars, and ask for a song. The whole pub sings "The Wild Rover" and the alien claps in the right places.

![Inside the Curragower: a regular asks the alien a question](docs/screenshots/pub.jpg)

### Meets the traffic

European hatchbacks with Limerick plates keep to the left. So does a donkey and cart with milk churns, at its own speed, with a queue behind it. Everything stops for the alien, which is more than can be said for the rain.

![A donkey and cart in the city centre](docs/screenshots/donkey.jpg)

### Reads the signs

Street name plates are in Irish and English, as they should be. Shop names are real ones from OpenStreetMap, on the buildings they belong to.

![A blue bilingual street name plate](docs/screenshots/sign.jpg)

### Goes inside

King John's Castle, St Mary's Cathedral, St John's Cathedral and the Hunt Museum can be entered. A guide in each tells the history. The alien whispers in the cathedral, like everybody else.

![The nave of St Mary's Cathedral with the verger](docs/screenshots/st-marys.jpg)

### Says goodbye properly

Press L twice. The saucer does a lap of the city for one last look, then climbs until the whole Earth is in the window, with a small glow where Limerick is.

![The saucer flying over Limerick](docs/screenshots/flyby.jpg)

![The saucer in front of the Earth, Ireland towards the camera](docs/screenshots/earth.jpg)

![The goodbye: thank you for the memories, Limerick](docs/screenshots/goodbye.jpg)

## Things to know before you complain

- It rains the whole time. This is not a bug. It is Limerick.
- The alien cannot swim, and has stopped trying.
- The continents on the Earth were drawn by hand from a few points each. Geographers should look away.
- The music is made by the browser from sine waves, with no sound files. It is recognisably a session, in the way a child's drawing is recognisably a horse.
- The history is told carefully, with hedges where tradition is uncertain. If you are from Limerick and something is wrong, you are probably right.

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
