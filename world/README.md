# Automation World

An interactive 3D digital twin of this repository's test automation ecosystem, built with
**React 18, TypeScript, Three.js and @react-three/fiber**. The city is a working web app: each
building, window, rack, conveyor packet and drone stands for a real part of the automation
system or something happening in it.

```bash
# from the repo root
npm run world:install
npm run world:dev        # http://127.0.0.1:3210 (port picked outside Windows' reserved ranges)
npm run world:build      # production bundle in world/dist
```

## Hybrid data model

| Source | What | How |
| --- | --- | --- |
| **Real** (`scripts/scan-repo.mjs`, runs before `dev`/`build`) | Every Playwright test (title, describe, file:line, project) · historical results from all `allure-results` folders (status, duration, flip-rate flakiness) · page objects and which ones tests exercise (coverage) · CI stages from `.github/workflows` · browsers from `playwright.config.ts` projects · external hosts referenced in code · git branch/commits | Static analysis → `src/data/inventory.json` (gitignored). `.env` files are never read. |
| **Simulated** (`src/sim/store.ts`) | Live pipeline runs, worker execution, retries/flaky passes, regressions, environment outages, defects and AI agents | Seeded from the real data: durations come from Allure averages, flakiness from historical flip rate, and dependencies from the hosts each test uses |

## Districts

| District | Represents | Live visuals |
| --- | --- | --- |
| Automation HQ | Framework core | Coverage ring, health beacon, last-run band, globe spin = throughput |
| UI / API / Integration / E2E | Test inventory by category | **One window per test**, coloured by last result; white blink = running; the tower adds floors as AI-generated tests arrive; the roof halo shows pass rate |
| CI/CD Factory | GitHub Actions workflow | One gantry per workflow step; job cubes ride the conveyor; queued jobs stack at the intake |
| Execution Center | Playwright workers | One rack per worker, with an LED for status and a bar for progress; the pallet holds the queued-test cubes |
| Reporting Tower | Allure analytics | A ring chart of pass rate per run (dim = Allure history, bright = live); rings turn amber for flaky tests |
| AI Agent Hub | Agentic automation | Drones: investigator, maintainer, generator, analyst |
| Defect Center | Failure triage | Orbiting markers, one per open defect, coloured by lifecycle stage |
| Infrastructure | Browsers, services, DB, containers | Status light per environment; outages blink red |

Glowing conduits carry ambient traffic, and their brightness follows real activity. Each event
in the simulation (dispatch, result, failure, heal) also fires a bright packet along the matching
conduit.

## Interaction

- **Hover** a building to see a metrics tooltip. Hover a window, rack, environment or drone to see that item.
- **Click** a building to fly the camera to it and open its detail panel. Click an item for drill-down: test history, worker, defect timeline, pipeline run, agent log or environment.
- Actions: run the pipeline, run a single test, generate a test with AI, inject or restore outages, scale workers, change speed or pause, and toggle chaos, auto-CI and glow.
- Keys: `1`–`0` jump to a district · `Esc` back/close · `P` pipeline · `Space` pause · `R` reset view.

## Structure

```
scripts/scan-repo.mjs   repo scanner (real data)
src/data/               inventory types + seeding
src/sim/                zustand simulation engine (10 Hz tick) + render clock interpolation
src/world/              3D scene: layout, districts, conduits/pulses, agents, camera rig
src/ui/                 HUD, tooltips, detail panels, charts
```
