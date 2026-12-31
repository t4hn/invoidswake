# In Void's Wake

A 2D hex-sector space exploration, mining, salvage, station-building, fleet management, and combat sandbox built with React 19, TypeScript, Tailwind CSS, HTML5 Canvas, and a procedural Web Audio engine.

## Quick Start

```bash
npm install
npm run dev
```

The dev server starts on `http://localhost:3000`.

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start Vite development server (`0.0.0.0:3000`) |
| `npm run build` | Build production bundle into `dist/` |
| `npm run preview` | Preview the production build locally |
| `npm run lint` | Run TypeScript typecheck (`tsc --noEmit`) |
| `npm test` | Run Vitest unit & simulation test suite once |
| `npm run test:watch` | Run Vitest in watch mode |
| `npm run clean` | Remove `dist/` |

## Architecture Overview

```text
src/
├── App.tsx                  # Root shell, modal orchestration, and HUD wiring
├── assets/                  # WebP ship, hostile, asteroid, station, weapon, and deck sprites
├── canvas/                  # 2D HTML5 Canvas rendering layers (backdrop, celestial, ship, hostiles, weapons, overlays)
├── components/              # React UI modals, HUD overlays, radar, touch controls, station decks, maps
│   ├── drawer/              # ShipOS app drawer views (comms, telemetry, options)
│   ├── sectorChart/         # Hex galaxy chart canvas, camera, bookmarks, inspector
│   ├── station/             # Home Station deck views (Bridge, Shipyard, Refinery, Power Core, etc.)
│   └── systemMap/           # Live orbital system map canvas
├── hooks/                   # Game loop, flight input, audio sync, auto-save, canvas resize, station actions
├── simulation/              # Pure/deterministic game simulation, worldgen, economy, AI, and audio
│   ├── engine.ts            # Core universe state creation and simulation orchestrator
│   ├── engine/              # Extracted per-tick simulation sub-modules (camera/particles, combat, station/fleet)
│   └── __tests__/           # Vitest simulation and visual-math test suites
└── types/                   # Domain TypeScript interfaces (universe, ship, station, npc, hostiles, contracts, save)
```

## Core Systems

- **Exploration & WorldGen**: Seeded hex-grid galaxy with procedural stars, planets, moons, asteroid belts, cosmic phenomena, and spaceborne ecology.
- **Flight, Mining & Salvage**: Dual maneuver/supercruise flight model, mining beam extraction, proximity scooping, and timed derelict salvage with volatile fuses.
- **Combat & Survivability**: Primary ship weapons with capacitor heat, hostile AI archetypes (Sentinel Drones, Raider Scouts, Raider Corvettes), shields, hull damage, and sector environmental hazards.
- **Station & Fleet**: Multi-deck Home Station (Refinery, Shipyard, Storage, Power Core, Crew Quarters, Observatory, Repair & Upgrade Bay), territory claiming, autonomous system fleets, NPC enclaves, and free traders.
- **Procedural Audio**: Web Audio synthesizer for thrusters, mining beams, weapons, radar/telemetry cues, and ambient soundscapes.
