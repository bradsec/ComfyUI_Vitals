# ComfyUI-Vitals - Resource monitor for ComfyUI

A lightweight resource monitor for ComfyUI with CPU, RAM, NVIDIA GPU, VRAM and
temperature readings. Click the top bar meters or open Vitals in the sidebar
while working on your workflow. No workflow nodes or connections are required.

## Features

- CPU and RAM usage, plus utilization, VRAM and temperature for each NVIDIA GPU.
- Five-minute graphs and ring gauges. Blue changes to violet above 60% for
  CPU and GPU, or amber for memory. RAM and VRAM turn red and show
  “nearly full” at 90% or higher.
- Automatic detection of multiple NVIDIA GPUs, with an All GPUs / individual
  GPU display filter.
- Refresh intervals of 1, 2 or 5 seconds, plus Pause and Resume.
- Sampling runs while any view is visible, including the top bar. Pause or hide the browser tab to stop it.
- No chart libraries, sampling subprocesses, CUDA allocations or outbound requests.

## Preview

### Top bar and details

![Top bar meters and five-minute resource details](preview_topbar.png)

### Sidebar

<img src="preview_sidepanel.png" alt="Vitals sidebar showing CPU, RAM, GPU utilization and VRAM history graphs" width="420">

## Requirements

- ComfyUI with the sidebar and settings APIs and a browser with native popover support.
- Python 3.10 or newer, subject to your ComfyUI version's own requirements.
- `psutil>=5.9.8` for CPU and RAM readings; ComfyUI already requires psutil.
- `nvidia-ml-py>=12.560.30` and a working NVIDIA driver for NVIDIA GPU readings.
- `aiohttp`, supplied by ComfyUI, for the local resource endpoint.

CPU and RAM monitoring work without NVIDIA hardware. AMD, Intel, Apple GPU and
MIG-specific monitoring are not implemented. An unavailable GPU sensor shows
`--` without hiding other available readings. A device that cannot be enumerated
does not prevent detection of other GPUs.

## Installation

### Manual install

Place the package in your ComfyUI installation with this structure:

```text
ComfyUI/
└── custom_nodes/
    └── ComfyUI_Vitals/
        ├── __init__.py
        ├── collector.py
        ├── service.py
        ├── requirements.txt
        └── js/
```

From the **ComfyUI directory**, install dependencies using the same Python
environment that runs ComfyUI:

```bash
python -m pip install -r custom_nodes/ComfyUI_Vitals/requirements.txt
```

For **ComfyUI Windows portable**, run this from the portable installation's
root directory instead:

```powershell
.\python_embeded\python.exe -m pip install -r .\ComfyUI\custom_nodes\ComfyUI_Vitals\requirements.txt
```

### ComfyUI Manager

Use the manual installation instructions above. Manager and registry
installation have not been verified.

## Quick start

Restart ComfyUI, refresh the browser, and select **Vitals** in the left sidebar.
You should see CPU and RAM readings and graphs for any detected NVIDIA GPUs.
There is no node to search for in the Add Node menu.

## Usage

| Control | Behaviour |
|---|---|
| Refresh | Choose 1, 2 or 5 seconds. Default: 2 seconds. |
| Pause / Resume | Stop or restart resource updates. |
| GPU | Show all detected NVIDIA GPUs or one device. Appears only with multiple GPUs. |

Click the top bar meters to see details for all devices. Press
Escape or click outside to close. Narrow toolbars hide numbers first, then
labels. At 690 px or less the top bar meters are hidden; use the sidebar. With **All GPUs**, the meters pair the busiest GPU with its own VRAM.
Selecting a GPU changes the meters and filters the sidebar.

**Settings > Vitals > Display > Show top bar meters** defaults to on and takes
effect immediately. If the host menu is unavailable, use the sidebar.
Closing the sidebar leaves the top bar meters running. Pause stops all views.
To stop sampling automatically when the sidebar closes, turn off the top bar
meters.

Graphs share a five-minute window from 0 to 100%. Gaps mark missed readings,
including pauses and time in a hidden browser tab. Refresh and GPU selection
are saved locally. History lasts only for the current page.

## Understanding the readings

- **CPU and RAM:** system-wide usage on the ComfyUI server, including other apps.
- **RAM used:** total minus available memory, treating reclaimable cache as available.
- **GPU and VRAM:** system-wide readings for each physical NVIDIA GPU visible
  to NVML. The GPU selector does not change ComfyUI's execution device. NVML
  indices are not necessarily CUDA device indices.
- **Memory units:** GB labels use 1,073,741,824 bytes per unit. Temperature is shown in degrees Celsius.
- **-- or Unavailable** indicates a missing sensor or CPU baseline warmup. CPU can show -- on the
  first sample and after a long pause.
- **Pause / Resume:** the button indicates whether updates are manually paused.
  Dimmed readings are stale while paused, hidden, waiting for data or offline.
  Request errors appear in the Pause button tooltip.

GPU detection runs on the first sample. Restart ComfyUI after changing drivers
or available GPUs.

## Resource use

One worker collects readings on demand. A shared one-second cache combines
requests from multiple clients. There is no background sampling loop, and
history is kept only in the browser. An in-flight driver query may finish after
the monitor closes.

## Privacy

The read-only `/vitals/stats` endpoint returns only what the meters display:

- CPU load, and RAM used and total.
- For each NVIDIA GPU: index, name, load, VRAM used and total, and temperature.
- The sample time and a short GPU status message.

It does not return the CPU model, usernames, file paths, processes or network
details. Vitals sends nothing to outside services and stores no history on disk.

ComfyUI has no login, so anyone who can reach your ComfyUI server can read
these values. ComfyUI's own `/system_stats` is open in the same way. Keep the default
`127.0.0.1` listen address, or restrict network access, if that matters to you.

## Compatibility

Tested on **ComfyUI 0.50.0**, **frontend 1.62.3**, **Python 3.12.12**, Linux, Chrome and an
NVIDIA RTX 3090. Multiple-GPU display and partial sensor failures were tested
with simulated devices; physical multi-GPU hardware remains unverified.

The package uses V3 extension registration on supported backends and a V1
fallback on older backends. It registers no executable workflow nodes. The V3
path was runtime-tested; the V1 path has simulated import tests only. Older
frontends, Windows and macOS have not been runtime-tested.

## Troubleshooting

- **Vitals is missing:** restart ComfyUI, check its startup log for import
  errors, then hard-refresh the browser with Ctrl+Shift+R.
- **GPU readings are missing:** install requirements in ComfyUI's Python
  environment and confirm the NVIDIA driver works. Restart ComfyUI afterwards.
- **Readings stay dimmed:** select Resume if paused. Otherwise, hover over Pause
  for a request error, confirm ComfyUI is running and inspect its log.
- **Old controls remain after an update:** hard-refresh the browser.

To uninstall, remove the `ComfyUI_Vitals` folder from `custom_nodes` and restart
ComfyUI. If you installed using a symlink, remove only that symlink.

## Development

From the package directory:

```bash
python -m unittest discover -s tests -v
node --test tests/vitals_core.test.mjs
node --input-type=module --check < js/vitals.js
```

Tests require psutil and aiohttp. ComfyUI and NVIDIA hardware are not required
for the unit tests. Use Node.js 22.19 or later for the JavaScript checks.

The optional browser regression uses Playwright against an isolated running
ComfyUI server. Install Playwright in your test environment, then run
`python tests/browser_visibility.py`. Set `VITALS_TEST_URL` (default
`http://127.0.0.1:8189`) and `CHROME_PATH` to your test server and Chrome
executable. Use a fresh test profile with the meters enabled. The test toggles the setting,
checks popover dismissal and simulates visibility changes to verify polling
and history gaps in the sidebar and top bar details.

## Support

If you find this useful, please consider starring the repo. Stars help other
people discover these nodes.

You can also support development through [Ko-fi](https://ko-fi.com/bradsec)
or [report a problem on GitHub](https://github.com/bradsec/ComfyUI_Vitals/issues).

## Credits and acknowledgements

- **psutil** by [Giampaolo Rodola and contributors](https://github.com/giampaolo/psutil), BSD-3-Clause. Reads CPU and RAM usage.
- **[nvidia-ml-py](https://pypi.org/project/nvidia-ml-py/)** by [NVIDIA Corporation](https://forums.developer.nvidia.com), BSD-3-Clause. Reads GPU metrics through NVML.
- **aiohttp** by [Nikolay Kim, Andrew Svetlov and contributors](https://github.com/aio-libs/aiohttp), Apache-2.0. Serves the local resource endpoint.
