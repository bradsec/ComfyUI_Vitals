# Changelog

## 0.3.0 - 2026-12-27

- Remove Detach and the floating bar. The top bar shows the same meters and opens the same details.

## 0.2.3 - 2026-12-27

- Show VRAM in its own card, spaced like CPU and RAM. With several GPUs, each VRAM card names its GPU.

## 0.2.2 - 2026-12-27

- Give VRAM its own ring gauge, with used and free memory, in the details panel and sidebar.

## 0.2.1 - 2026-12-27

- Stop reading and returning the CPU model, architecture and core counts. The meters do not need them, and they identify the computer.
- List everything the `/vitals/stats` endpoint returns in the README.

## 0.2.0 - 2026-12-27

- Show CPU, RAM, GPU and VRAM meters in the top bar by default. Click for details or hide them in Settings > Vitals > Display.
- Share five-minute charts, memory warnings and GPU selection across the sidebar, floating bar and top bar. Visible meters keep sampling after the sidebar closes. Pause and hidden browser tabs stop all views.

- R02: Exclude the entire local `docs/` directory from Git.
- R03: Continue detecting other NVIDIA GPUs when a device handle or name is unavailable.
- R04: Preserve dependency import errors on subsequent sampling requests.
- R05: Preserve graphs across browser-tab switches, mark sampling gaps and suppress intentional-abort offline flashes.
- R06: Log failed sampling during shutdown without preventing later host cleanup handlers.
- Remove status text from docked and detached monitors; retain Pause/Resume, stale dimming and error tooltips.
- Arrange detached controls in compact rows beside the graphs, with a full-width GPU selector when needed.
- Remove the detached Close button; keep Pause and Dock in an equal-width button row.
