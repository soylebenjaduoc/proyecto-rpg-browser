# AGENTS.md

## Architecture & Stack
- Monorepo (TypeScript): `/client` (Vite + Phaser 3 WebGL, `pixelArt: true`), `/server` (Node.js + Socket.IO + SQLite), `/shared` (types, net contracts, `iso<->world` math, `/shared/data/*.json`).
- **Core rule:** All physics, collisions, hitboxes, ranges and networking run in flat 2D (`worldX`, `worldY`). Isometric projection + Z-sorting are render-only.
- **Data-driven:** Items, affixes, starter kits, furniture, enemies, skills and bosses live in `/shared/data/*.json`. Never hardcode content balance in logic.
- **Performance:** World split into chunks (camera culling), server ticks 15-20 Hz, compact payloads, Area of Interest (AOI). Disable browser `contextmenu` on canvas (right-click moves/attacks).

## Closed Game Invariants (do not alter; see `GDD.md`)
- 100% isometric in all scenes (fixed guild refuge & social zones; chunked open world + dynamic dungeon portals + 4 boss facade doors).
- Controls: right-click move/basic attack; `Q/W/E/R` skills with cooldown (skillshots first in MVP).
- Character: level/XP raises base stats. Permadeath deletes character and all equipped gear.
- 8 gear slots (`mainWeapon`, `offhand`, `helmet`, `cloak`, `chest`, `pants`, `boots`, `gloves`), bounded Terraria-style random affixes on drop.
- Respawn: choose 1 of 5 starter kits (`heavySword`, `dualDaggers`, `swordAndShield`, `magicStaff`, `bow`), sell value `0`.
- Account persistence (survives death): gold and furniture (`ownerId` returns furniture if leaving guild). Guild refuges are permanent.
- **Enderchest:** 100% personal per `accountId` (NO shared guild stash), expandable with max-level boss coins.

## Workflow & Token Saving
- Work on **one phase per session** (`ROADMAP.md`). Wait for approval before starting the next phase or installing new deps.
- Never read, search or edit `node_modules`, `dist`, SQLite binaries or generated files.
- Keep files modular and under 200 lines. Code, types, folders and comments in English.
- If a file does not need changes, do not touch it or print it in chat.

## Coding Mode (`ponytail` - `full`)
- Follow `.opencode/skills/ponytail/SKILL.md` in `full` mode (do NOT switch to `ultra`).
- Smallest complete change: reuse existing helpers/deps, no extra abstractions or "for later" code, keep platform values as-is.
- Never cut trust-boundary validation, error handling preventing data loss, security, or explicit GDD requirements.
- Mark known temporary limits with `shortcut: <limit>, <when to upgrade>`. Leave one small test or assert check for new non-trivial logic.
- Replies in Spanish, max 5 lines: files changed, command/build result, and errors. End with 1-2 lines stating what was skipped/not checked and any risk.

## Commands
- `npm run dev:client`: Vite dev server for client (port 3000)
- `npm run dev:server`: Node watch mode for server
- `npm run build`: Builds shared, client, and server packages
- `npm test`: Runs workspace tests

## Art & Grid Specs (single source of truth)
- Isometric tile (2:1): `TILE_W = 64`, `TILE_H = 32` (define once in `/shared/src/iso.ts`; never hardcode elsewhere).
- Character sprites: `48x64` px PNG , `pixelArt: true`, anchor at bottom-center (`origin(0.5, 1)` so feet align with tile center).
- Directions: artist draws only right-facing diagonals (SE, NE); client flips horizontally for SW, NW.
- Placeholders must use these exact base footprints until final spritesheets arrive in Phase 6.