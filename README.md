# Cartographer's Sanctum — D&D Map Generator

A scriptable, biome-aware D&D map generator. Node.js webapp, dockerized, sources all reference data (monsters, items, species, classes, backgrounds, spells) from a local `./data/` folder.

- **Web UI** with hover-tooltips, an interactive map, and a references panel.
- **REST API** for programmatic use.
- **CLI** for headless generation.
- **Exports** to JSON, PNG image, and PDF — image & PDF include a reference appendix of every monster, item, and NPC placed on the map.
- **11 biomes**: Verdant Forest, Forgotten Dungeon, Blistering Desert, Frozen Tundra, Mire of Whispers, Stormpeak Highlands, Stormbreak Coast, Riverside Town, The Underdark, Open Grasslands, and Cinder Wastes.
- **Deterministic seeded generation** — same seed yields the same map.

## Quick start

```bash
docker compose up --build
# then open http://localhost:3000
```

That's it. The `./data` folder is mounted read-only into the container, so you can swap reference JSONs without rebuilding the image.

To use it without Docker:

```bash
npm install
npm start
```

## File layout

```
.
├── data/                      <- reference JSONs live here
│   ├── backgrounds.json
│   ├── classes.json
│   ├── items.json
│   ├── monsters.json
│   ├── species.json
│   └── spells.json
├── src/
│   ├── server.js              <- Express server
│   ├── dataLoader.js          <- reads & indexes ./data
│   ├── generator/
│   │   ├── index.js           <- orchestrator
│   │   ├── biomes.js          <- biome palettes & filters
│   │   ├── terrain.js         <- noise / room / cave / coast algorithms
│   │   ├── encounters.js      <- monster, loot, NPC placement
│   │   └── rng.js             <- seeded RNG & value noise
│   └── export/
│       ├── jsonExport.js
│       ├── imageExport.js     <- node-canvas
│       └── pdfExport.js       <- pdfkit
├── public/                    <- web UI
├── bin/cli.js                 <- CLI
├── Dockerfile
└── docker-compose.yml
```

## Biomes

Each biome has its own terrain palette, generation algorithm, monster filter, loot filter, and species/class hints for NPC generation.

| Key | Label | Terrain |
| --- | --- | --- |
| `forest` | Verdant Forest | noise |
| `dungeon` | Forgotten Dungeon | rooms & corridors |
| `desert` | Blistering Desert | noise |
| `arctic` | Frozen Tundra | noise |
| `swamp` | Mire of Whispers | noise |
| `mountain` | Stormpeak Highlands | noise |
| `coastal` | Stormbreak Coast | coast |
| `urban` | Riverside Town | rooms & streets |
| `underdark` | The Underdark | cellular caves |
| `plains` | Open Grasslands | noise |
| `volcanic` | Cinder Wastes | noise |

## REST API

All endpoints accept and return JSON unless noted.

### `GET /api/biomes`
List available biomes.

### `GET /api/stats`
Counts of reference entries loaded from `./data/`.

### `POST /api/generate`
Generate a map.

Body:
```json
{
  "biome": "forest",
  "width": 40,
  "height": 30,
  "seed": "shadowmoor-7",
  "partyLevel": 3,
  "monsterCount": 6,
  "itemCount": 4,
  "npcCount": 3,
  "name": "The Greywood"
}
```

### `POST /api/export/json`, `/api/export/image`, `/api/export/pdf`
Returns a downloadable file. Body may be either a full map (`{ "map": <map object> }`) or the same options as `/api/generate` (in which case it generates first).

For the PNG endpoint, you may pass `?tileSize=48` (defaults to 32).

## CLI

```bash
# List biomes
node bin/cli.js list-biomes

# Generate JSON
node bin/cli.js generate --biome dungeon --seed cryptkeeper --out crypt

# Generate PDF and PNG together
node bin/cli.js generate --biome arctic --seed hoard --width 60 --height 40 \
    --party-level 7 --monsters 10 --items 6 --npcs 4 \
    --format pdf --format png --out hoard

# Use a config file
echo '{"biome":"underdark","width":50,"height":50,"seed":"deepdrow","partyLevel":9}' > drow.json
node bin/cli.js generate --config drow.json --format json --out drow
```

## Map JSON schema

```json
{
  "schema": "dnd-mapgen/1",
  "name": "Forgotten Dungeon - seed:cryptkeeper",
  "biome": "dungeon",
  "biomeLabel": "Forgotten Dungeon",
  "biomeDescription": "...",
  "width": 40, "height": 30,
  "seed": "cryptkeeper", "seedHash": 1234567890,
  "partyLevel": 3,
  "palette": { "wall": "#1a1714", "floor": "#3a342c", "...": "..." },
  "grid": [ ["wall","wall","floor", "..." ], [ "..." ] ],
  "rooms": [ { "x": 3, "y": 4, "w": 5, "h": 6 } ],
  "entities": {
    "monsters": [{ "kind":"monster", "x":12, "y":7, "group":1,
                   "ref": { "name":"...", "type":"...", "cr":2, "size":"medium",
                            "alignment":"...", "description":"...", "publisher":"...", "book":"..." }}],
    "items":    [{ "kind":"item",    "x":22, "y":14,
                   "ref": { "name":"...", "rarity":"uncommon", "itemType":"wondrous",
                            "description":"...", "publisher":"...", "book":"..." }}],
    "npcs":     [{ "kind":"npc",     "x":5, "y":9,
                   "ref": { "name":"Aelar of the Black Hill", "level":4,
                            "species":"Elf", "class":"Wizard", "background":"Sage",
                            "disposition":"wary",
                            "speciesRef": {...}, "classRef": {...}, "backgroundRef": {...} }}]
  },
  "generatedAt": "2026-05-24T11:42:00.000Z"
}
```

## Scripting examples

### Bash — generate a batch of maps

```bash
for s in dawnreach owlmere blackthorn marrowvale; do
  node bin/cli.js generate --biome swamp --seed "$s" --format pdf --out "swamp-$s"
done
```

### Node — programmatic use

```js
const { loadAll } = require('./src/dataLoader');
const { generateMap } = require('./src/generator');
const { exportPdf } = require('./src/export/pdfExport');
const fs = require('fs');

const data = loadAll();
(async () => {
  const map = generateMap({ biome: 'volcanic', seed: 'forge-of-anvar',
                            partyLevel: 12, width: 50, height: 40 }, data);
  fs.writeFileSync('forge.pdf', await exportPdf(map));
})();
```

### curl — REST

```bash
# Generate and save a PDF in one shot
curl -X POST http://localhost:3000/api/export/pdf \
     -H 'Content-Type: application/json' \
     -d '{"biome":"underdark","seed":"deepdrow","partyLevel":9}' \
     --output deepdrow.pdf
```

## Customizing biomes

Add or modify biome definitions in `src/generator/biomes.js`. Each biome supplies its palette, terrain algorithm (`noise` / `rooms` / `caves` / `coast`), encounter filters, loot filters, and NPC hints. The data layer matches against your reference JSONs by type, CR/rarity, and keyword.

## Swapping reference data

The container mounts `./data` read-only. Drop any compatible JSONs in there (matching the same `{ name, description, properties, publisher, book }` shape) and restart the container. The generator will pick them up.

## License

MIT.
