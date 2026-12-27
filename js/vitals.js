import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";

import { areaPath, historyPath, level, memory, percent, reading, record, selectGPU } from "./vitals_core.js";

const preferences = { interval: 2000, gpu: "all", x: 80, y: 100 };
try {
    const saved = JSON.parse(localStorage.getItem("ComfyUI.Vitals.preferences"));
    if (saved && typeof saved === "object") {
        if ([1000, 2000, 5000].includes(saved.interval)) preferences.interval = saved.interval;
        if (typeof saved.gpu === "string" && /^(all|[0-9]{1,4})$/.test(saved.gpu)) preferences.gpu = saved.gpu;
        for (const axis of ["x", "y"]) {
            if (typeof saved[axis] === "number" && Number.isFinite(saved[axis])) preferences[axis] = saved[axis];
        }
    }
} catch (error) {
    console.debug("Vitals preferences unavailable:", error);
}
function savePreferences() {
    try { localStorage.setItem("ComfyUI.Vitals.preferences", JSON.stringify(preferences)); }
    catch (error) { console.debug("Vitals preferences could not be saved:", error); }
}

function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

function meters() {
    const button = element("button", "vitals-meters");
    button.type = "button";
    button.setAttribute("aria-haspopup", "dialog");
    button.setAttribute("aria-expanded", "false");
    for (const label of ["CPU", "RAM", "GPU", "VRAM"]) {
        const meter = element("span");
        meter.append(element("i"), element("small", "", label), element("b"));
        button.append(meter);
    }
    return button;
}

function updateMeters(button, values, paused) {
    const labels = Array.from(button.children, (meter, i) => {
        const value = values[i];
        meter.dataset.level = level(value, i % 2 === 1);
        meter.style.setProperty("--fill", (value ?? 0) + "%");
        meter.classList.toggle("vitals-missing", value === null);
        meter.lastChild.textContent = percent(value);
        meter.title = meter.children[1].textContent + " " + percent(value)
            + (meter.dataset.level === "red" ? " nearly full" : "");
        return meter.title;
    });
    button.title = (paused ? "Vitals paused" : "Vitals") + ": " + labels.join(", ");
    button.setAttribute("aria-label", button.title);
}

function chart(history, key, now, color) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 300 100");
    svg.setAttribute("preserveAspectRatio", "none");
    svg.setAttribute("aria-hidden", "true");
    svg.classList.add("vitals-chart");
    svg.dataset.level = color;
    const line = document.createElementNS(svg.namespaceURI, "path");
    line.setAttribute("d", historyPath(history, key, now));
    const area = document.createElementNS(svg.namespaceURI, "path");
    area.classList.add("vitals-area");
    area.setAttribute("d", areaPath(line.getAttribute("d")));
    svg.append(area, line);
    return svg;
}

function details(data, history, now, filter) {
    const content = document.createDocumentFragment();
    content.append(element("p", "vitals-caption", "Last 5 minutes · 0 to 100%"));
    const values = history.at(-1)?.values ?? {};
    function card(key, title, subtitle, extra) {
        const value = data ? values[key] : null;
        const section = element("section", "vitals-card");
        section.dataset.level = level(value, key === "ram");
        const ring = element("strong", "vitals-ring", percent(value));
        ring.style.setProperty("--fill", (value ?? 0) + "%");
        const text = element("div");
        text.append(element("h3", "", title), element("p", "", subtitle));
        if (extra) text.append(element("p", "", extra));
        if (section.dataset.level === "red") text.append(element("strong", "vitals-warning", "RAM nearly full"));
        section.append(ring, text, chart(history, key, now, section.dataset.level));
        content.append(section);
        return section;
    }
    const info = data?.cpu_info;
    const counts = [info?.cores && `${info.cores} cores`, info?.threads && `${info.threads} logical processors`];
    card("cpu", "CPU", info?.model || info?.architecture || "Unavailable", counts.filter(Boolean).join(" · "));
    const ram = data?.ram;
    const gb = 2 ** 30;
    const valid = memory(ram?.used, ram?.total) !== null;
    card("ram", "RAM", valid ? `${Math.round(ram.used / gb)} of ${Math.round(ram.total / gb)} GB used` : "Unavailable",
        valid ? `${((ram.total - ram.used) / gb).toFixed(1)} GB free` : "");
    for (const gpu of data?.gpus ?? []) {
        if (filter !== "all" && filter !== gpu.id) continue;
        const temp = Number.isFinite(gpu.temperature) ? Math.round(gpu.temperature) + " °C" : "-- °C";
        const section = card("gpu" + gpu.id, `GPU ${gpu.id} · ${gpu.name || "Unavailable"}`,
            `GPU ${percent(gpu.utilization)} · ${temp}`);
        const key = "vram" + gpu.id;
        const color = level(values[key], true);
        const amount = values[key] === null ? "Unavailable"
            : `${(gpu.memory_used / gb).toFixed(1)} of ${Math.round(gpu.memory_total / gb)} GB`;
        const label = element("p", "vitals-vram", "VRAM " + amount);
        if (color === "red") label.append(element("strong", "vitals-warning", " · nearly full"));
        section.append(label, chart(history, key, now, color));
    }
    content.append(element("p", "vitals-caption", data?.gpu_status || "GPU unavailable"));
    return content;
}

function createMonitor() {
    const panel = element("div", "vitals-panel");
    const header = element("header", "vitals-header");
    header.append(element("h2", "", "Vitals"), element("p", "", "Room to create."));
    const controls = element("div", "vitals-controls");
    const intervalLabel = element("label", "", "Refresh");
    const interval = element("select");
    interval.setAttribute("aria-label", "Refresh");
    for (const seconds of [1, 2, 5]) {
        const option = element("option", "", `${seconds}s`);
        option.value = String(seconds * 1000);
        option.selected = seconds * 1000 === preferences.interval;
        interval.append(option);
    }
    intervalLabel.append(interval);
    const pause = element("button", "", "Pause");
    pause.type = "button";
    pause.setAttribute("aria-pressed", "false");
    const detach = element("button", "", "Detach");
    detach.type = "button";
    const gpuLabel = element("label", "", "GPU");
    const gpuSelect = element("select");
    gpuSelect.setAttribute("aria-label", "GPU");
    const all = element("option", "", "All GPUs");
    all.value = "all";
    gpuSelect.append(all);
    gpuLabel.append(gpuSelect);
    gpuLabel.hidden = true;
    const grip = element("button", "vitals-grip", "Vitals");
    const moveIcon = element("span", "pi pi-arrows-alt");
    moveIcon.setAttribute("aria-hidden", "true");
    grip.prepend(moveIcon);
    grip.type = "button";
    grip.hidden = true;
    grip.title = "Drag to move. Arrow keys move 10 pixels; Shift moves 40.";
    grip.setAttribute("aria-label", "Move Vitals bar");
    controls.append(grip, intervalLabel, gpuLabel, pause, detach);
    const top = meters();
    top.classList.add("vitals-top");
    const floating = meters();
    const cards = element("div", "vitals-details");
    panel.append(header, controls, floating, cards);
    const popup = element("div", "vitals-popup vitals-details");
    popup.popover = "auto";
    popup.tabIndex = 0;
    popup.setAttribute("role", "dialog");
    popup.setAttribute("aria-label", "Vitals details");
    document.body.append(popup);
    const history = [];
    let snapshot = null;
    let anchor = null;
    let timer = null;
    let request = null;
    let interrupted = true;
    let paused = false;
    let detached = false;
    let docking = false;
    let host = null;
    let placeholder = null;
    let drag = null;

    function render() {
        const gpu = selectGPU(snapshot?.gpus ?? [], gpuSelect.value);
        const values = [reading(snapshot?.cpu_percent), reading(snapshot?.ram.percent),
            reading(gpu?.utilization), memory(gpu?.memory_used, gpu?.memory_total)];
        updateMeters(top, values, paused);
        updateMeters(floating, values, paused);
        const now = performance.now();
        if (anchor) popup.replaceChildren(details(snapshot, history, now, "all"));
        if (host && !detached) cards.replaceChildren(details(snapshot, history, now, gpuSelect.value));
    }

    function showSnapshot(data) {
        if (!Number.isFinite(data?.timestamp) || !data.ram || !Array.isArray(data.gpus)
            || data.gpus.some(gpu => typeof gpu?.id !== "string" || !/^\d{1,4}$/.test(gpu.id))) {
            throw new Error("Invalid resource response");
        }
        const values = { cpu: reading(data.cpu_percent), ram: reading(data.ram.percent) };
        for (const gpu of data.gpus) {
            values["gpu" + gpu.id] = reading(gpu.utilization);
            values["vram" + gpu.id] = memory(gpu.memory_used, gpu.memory_total);
        }
        const ids = data.gpus.map(gpu => gpu.id);
        if (gpuSelect.length !== ids.length + 1 || ids.some((id, i) => gpuSelect.options[i + 1].value !== id)) {
            gpuSelect.replaceChildren(all);
            for (const id of ids) gpuSelect.append(new Option("GPU " + id, id));
            gpuSelect.value = ids.includes(preferences.gpu) ? preferences.gpu : "all";
            gpuLabel.hidden = ids.length < 2;
            if (detached) clampPosition();
        }
        snapshot = data;
        record(history, performance.now(), values, interrupted, preferences.interval);
        interrupted = false;
        render();
        stale(false);
        pause.title = "Pause resource updates";
    }
    function clampPosition(x, y) {
        const rect = panel.getBoundingClientRect();
        panel.style.left = `${Math.max(8, Math.min(x ?? rect.left, window.innerWidth - rect.width - 8))}px`;
        panel.style.top = `${Math.max(8, Math.min(y ?? rect.top, window.innerHeight - rect.height - 8))}px`;
    }

    function showPlaceholder() {
        placeholder?.remove();
        placeholder = element("p", "vitals-placeholder", "Vitals is in the floating bar. ");
        const dock = element("button", "", "Dock here");
        dock.type = "button";
        dock.addEventListener("click", dockPanel);
        placeholder.append(dock);
        host.append(placeholder);
    }

    function dockPanel() {
        if (!host?.isConnected) {
            if (docking) return;
            docking = true;
            const command = app.extensionManager.command;
            const toggle = command.commands.find((item) => item.id === "Workspace.ToggleSidebarTab.comfyui-vitals");
            if (!toggle) {
                docking = false;
                detach.title = "Sidebar command unavailable; open Vitals to dock";
                return;
            }
            if (!toggle.active?.()) {
                void command.execute(toggle.id, {
                    errorHandler: (error) => {
                        docking = false;
                        detach.title = String(error);
                    },
                }).catch((error) => {
                    docking = false;
                    detach.title = String(error);
                });
            }
            return;
        }
        finishDock();
    }

    function finishDock() {
        docking = false;
        detached = false;
        placeholder?.remove();
        panel.classList.remove("vitals-floating");
        panel.style.left = "";
        panel.style.top = "";
        grip.hidden = true;
        detach.textContent = "Detach";
        host.append(panel);
        render();
        detach.title = "";
        detach.focus();
    }

    detach.addEventListener("click", () => {
        if (detached) { dockPanel(); return; }
        detached = true;
        panel.classList.add("vitals-floating");
        grip.hidden = false;
        detach.textContent = "Dock";
        detach.title = "Open Vitals sidebar and dock";
        document.body.append(panel);
        showPlaceholder();
        clampPosition(preferences.x, preferences.y);
        detach.focus();
    });
    gpuSelect.addEventListener("change", () => {
        preferences.gpu = gpuSelect.value;
        savePreferences();
        render();
    });
    function savePosition() {
        const rect = panel.getBoundingClientRect();
        preferences.x = rect.left;
        preferences.y = rect.top;
        savePreferences();
    }
    grip.addEventListener("pointerdown", (event) => {
        if (event.button !== 0) return;
        const rect = panel.getBoundingClientRect();
        drag = { x: event.clientX - rect.left, y: event.clientY - rect.top };
        grip.setPointerCapture(event.pointerId);
        event.preventDefault();
    });
    grip.addEventListener("pointermove", (event) => {
        if (drag) clampPosition(event.clientX - drag.x, event.clientY - drag.y);
    });
    grip.addEventListener("pointerup", () => { drag = null; savePosition(); });
    grip.addEventListener("lostpointercapture", () => { drag = null; });
    grip.addEventListener("keydown", (event) => {
        const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
        if (!delta) return;
        event.preventDefault();
        const rect = panel.getBoundingClientRect();
        const step = event.shiftKey ? 40 : 10;
        clampPosition(rect.left + delta[0] * step, rect.top + delta[1] * step);
        savePosition();
    });
    function positionPopup() {
        if (!anchor) return;
        const rect = anchor.getBoundingClientRect();
        const top = Math.min(rect.bottom + 6, Math.max(8, innerHeight - 240));
        popup.style.top = top + "px";
        popup.style.maxHeight = Math.max(0, innerHeight - top - 8) + "px";
        popup.style.left = Math.max(8, Math.min(rect.right - popup.offsetWidth, innerWidth - popup.offsetWidth - 8)) + "px";
    }

    for (const button of [top, floating]) {
        button.popoverTargetElement = popup;
        button.addEventListener("click", event => {
            event.preventDefault();
            if (anchor === button) {
                popup.hidePopover();
                return;
            }
            anchor?.setAttribute("aria-expanded", "false");
            anchor = button;
            anchor.setAttribute("aria-expanded", "true");
            render();
            popup.showPopover();
            positionPopup();
            popup.scrollTop = 0;
            popup.focus();
        });
    }
    popup.addEventListener("beforetoggle", event => {
        if (event.newState === "closed") {
            anchor.setAttribute("aria-expanded", "false");
            anchor.focus({ preventScroll: true });
            anchor = null;
        }
    });
    window.addEventListener("resize", () => {
        if (detached) clampPosition();
        positionPopup();
    });

    const visible = new Set();
    function allowed() {
        return !document.hidden && !paused && visible.size > 0;
    }

    function stale(value) {
        for (const view of [panel, top, popup]) view.classList.toggle("vitals-stale", value);
    }

    async function poll() {
        timer = null;
        if (!allowed() || request) return;
        const controller = new AbortController();
        request = controller;
        const timeout = setTimeout(() => controller.abort(new DOMException("Resource request timed out", "TimeoutError")), 5000);
        try {
            const response = await api.fetchApi("/vitals/stats", { signal: controller.signal });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const data = await response.json();
            if (allowed() && !controller.signal.aborted) showSnapshot(data);
        } catch (error) {
            if (allowed() && (!controller.signal.aborted || controller.signal.reason?.name === "TimeoutError")) {
                snapshot = null;
                interrupted = true;
                render();
                stale(true);
                pause.title = error instanceof Error ? error.message : "Resource request failed";
            }
        } finally {
            clearTimeout(timeout);
            request = null;
            if (allowed()) timer = setTimeout(poll, preferences.interval);
        }
    }

    function sync() {
        if (!allowed()) {
            clearTimeout(timer);
            timer = null;
            request?.abort();
            interrupted = true;
            stale(true);
        } else if (!timer && !request) {
            void poll();
        }
    }
    pause.addEventListener("click", () => {
        paused = !paused;
        pause.title = paused ? "Resume resource updates" : "Waiting for a current sample";
        render();
        pause.textContent = paused ? "Resume" : "Pause";
        pause.setAttribute("aria-pressed", String(paused));
        sync();
    });
    interval.addEventListener("change", () => {
        clearTimeout(timer);
        timer = null;
        preferences.interval = Number(interval.value);
        savePreferences();
        sync();
    });
    document.addEventListener("visibilitychange", sync);
    const observer = new IntersectionObserver(entries => {
        for (const entry of entries) {
            if (entry.isIntersecting && entry.target.isConnected
                && entry.intersectionRect.width && entry.intersectionRect.height) visible.add(entry.target);
            else visible.delete(entry.target);
        }
        sync();
    });
    observer.observe(panel);
    observer.observe(popup);
    const group = app.menu?.settingsGroup?.element;
    if (group) {
        observer.observe(top);
    } else {
        console.warn("ComfyUI-Vitals: menu unavailable, use the Vitals sidebar.");
    }
    render();
    return {
        showTop(enabled) {
            if (enabled) {
                group?.before(top);
            } else {
                top.remove();
                if (anchor === top) popup.hidePopover();
                visible.delete(top);
                sync();
            }
        },
        mount(container) {
            host = container;
            if (docking) finishDock();
            else if (detached) showPlaceholder();
            else host.append(panel);
            render();
        },
        unmount() {
            host = null;
            placeholder?.remove();
            if (!detached) {
                panel.remove();
                visible.delete(panel);
                sync();
            }
        },
    };
}

const setting = "Vitals.Display.TopBar";
let monitor;

app.registerExtension({
    name: "ComfyUI.Vitals",
    settings: [{
        id: setting,
        name: "Show top bar meters",
        type: "boolean",
        defaultValue: true,
        onChange: value => monitor?.showTop(value),
    }],
    setup() {
        if (typeof app.extensionManager?.registerSidebarTab !== "function") {
            console.warn("ComfyUI-Vitals requires the ComfyUI sidebar extension API.");
            return;
        }
        const stylesheet = element("link");
        stylesheet.rel = "stylesheet";
        stylesheet.href = new URL("./vitals.css", import.meta.url).href;
        document.head.append(stylesheet);
        monitor = createMonitor();
        monitor.showTop(app.extensionManager.setting.get(setting) !== false);
        app.extensionManager.registerSidebarTab({
            id: "comfyui-vitals",
            icon: "pi pi-chart-line",
            title: "Vitals",
            tooltip: "ComfyUI Vitals: system resources",
            type: "custom",
            render: monitor.mount,
            destroy: monitor.unmount,
        });
    },
});
