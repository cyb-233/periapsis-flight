# Periapsis | Fleet Rendezvous

Periapsis is a third-person spaceflight game set around the K-07 relay station. You lead four scouts through a fleet, pass through two approach rings, and dock. The hardest part is slowing down. If you release the throttle, the ship keeps moving. You have to decide when to brake while you still have enough room.

This project was developed with OpenAI Codex for Introduction to Computer Programming with AI Assistance. It uses JavaScript, Three.js, WebGL 2, HTML and CSS. Vite builds a standalone game with no server-side component.

[中文说明](README.zh-CN.md) · [Image sources](src/world-assets.md)

## Play

Use a desktop browser with WebGL 2 and hardware acceleration. The game starts in English. The **中 / EN** button switches all menus, instruments and radio messages without restarting the flight.

- **Fleet flyby** plays a 28-second real-time camera tour. Press T on the menu to start and Esc to exit.
- **Free flight** lets you explore the station and fleet without flying the approach route.
- **Start flight** begins the docking mission. The gold marker points to the next target. Use the radar if the target leaves the screen.
- **Controls → Download offline game** saves the hosted game as a single HTML file. Open that file in a browser to play offline. The prebuilt [docs/index.html](docs/index.html) can also be downloaded directly from the repository.

## Docking walkthrough

1. Turn slightly up and left until the ship's heading lines up with the amber marker. Hold W to accelerate, then coast. Watch the velocity circle as well as the nose of the ship.
2. Fly through the outer ring, then the smaller inner ring in the direction of the station. If you overshoot a ring, return to its near side and approach again.
3. Press X to brake. At 136 m/s the ship needs about 136 m to stop. Start braking before the indicated stopping distance reaches the remaining range.
4. Switch to precision mode with Z. Use A/D and Space/C to center the square in the docking scope. Keep speed at or below 5 m/s and alignment error at or below 12°. Approach the port slowly. The station captures the ship automatically within 3.25 m of the target if the speed, direction and attitude checks pass.

The desktop flight log shows time, distance traveled and peak speed. During final approach the instruments compare the current speed and angle with the docking limits. On arrival or collision the report summarizes the flight. A collision also shows the relative impact speed.

## Controls

| Input | Action |
| --- | --- |
| Arrow keys or mouse after clicking the flight view | Pitch and yaw. Esc releases the pointer. |
| W / S | Forward and reverse thrust |
| Shift + W / X | Boost and brake |
| A / D, Space / C | Move sideways, up or down |
| Q / E | Roll |
| F / Z | Toggle flight assist or precision mode |
| G | Switch between Vanguard, Delta and Spread formations |
| V / J | Cycle four cameras or toggle cinematic view |
| Drag, scroll, double-click | Orbit, zoom, reset in the menu or cinematic view |
| H or P | Pause, view controls, restart or return to the menu |

Touch devices have steering and thruster controls. A keyboard gives access to all maneuvers.

## How the simulation works

The physics loop advances in steps of 1/120 second. It rotates local thrust into the station's coordinate system and updates velocity and position. Flight assist damps sideways drift. With assist off, the ship retains lateral and angular motion. Braking acceleration is 68 m/s², so the stopping estimate is speed squared divided by 136. The flight log adds the length of each step, including partial movement before a collision. Flying out and back therefore counts twice.

The scene has 48 ships including the player. Three carriers and 18 corvettes hold position relative to the station. Five patrol groups with a total of 22 scouts follow elliptical paths. The four wingmates move between formation slots, avoid nearby hulls and peel away near the port. Moving patrols use relative velocity for collision tests. Combinations of spheres approximate hard surfaces. The wingmates do not trigger a player crash.

The game compresses distances and planet sizes for a short flight. It uses a local frame with simplified thrust and braking. It does not calculate gravitational orbits. The spacecraft and station are built from geometry in code. Separate day, night, cloud and atmosphere layers light the planet. The renderer adjusts resolution to frame time and uses bloom and contact shadows on supported hardware.

## Code map

| File | Responsibility |
| --- | --- |
| [src/main.js](src/main.js) | Game states, fixed time steps, cameras and rendering |
| [src/flight.js](src/flight.js) | Physics, log, collision prediction and docking |
| [src/fleet.js](src/fleet.js) | Placement, patrol paths and formation changes |
| [src/models.js](src/models.js), [src/flagship.js](src/flagship.js), [src/escorts.js](src/escorts.js) | Player ship, station and fleet models |
| [src/world.js](src/world.js), [src/optics.js](src/optics.js), [src/flyby.js](src/flyby.js) | Sky, planet, camera effects and tour |
| [src/hud.js](src/hud.js), [src/input.js](src/input.js), [src/audio.js](src/audio.js) | Instruments, pilot input and synthesized sound |
| [src/locale.js](src/locale.js), [src/locale-static.js](src/locale-static.js) | English and Chinese text |
| [tests/flight.test.js](tests/flight.test.js) | Repeatable tests of flight behavior |

## Run and test locally

Use Node.js 22.12 or later in the 22.x series, or Node.js 24, with npm. Run these commands from the project root.

```sh
npm ci
npm test
npm run dev
```

Open the address printed by Vite. Use Ctrl+C to stop the development server. Run `npm run build` to create `dist/Periapsis.html`. Run `npm run pages` to also refresh `docs/index.html` for GitHub Pages using the main branch and the /docs folder.

The five automated tests cover return-trip distance and peak speed, stopping distance, approach direction and docking, rejected approaches, and moving traffic. They run without a graphics context. For a visual check, start a flight, accelerate, brake, switch languages and pause. Time should stop while paused, peak speed should survive braking, and restarting should clear the log.

## Development and credits

The first Git commit captures the existing playable fleet build. Nine later commits add the flight clock, path distance, peak speed, braking estimate, docking speed limit, angle comparison, result summary, tests and offline download. The documentation follows those changes. The original project prompts and English translations are supplied separately with the course submission.

The build embeds notices for Three.js, Barlow Condensed, IBM Plex Mono and the NASA imagery in the standalone HTML and writes a copy to `dist/THIRD-PARTY.txt`.
