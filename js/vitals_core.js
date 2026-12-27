const windowMs = 300_000;

export function reading(value) {
    return Number.isFinite(value) && value >= 0 && value <= 100 ? value : null;
}

export function percent(value) {
    return reading(value) === null ? "--" : `${Math.round(value)}%`;
}

export function memory(used, total) {
    return Number.isFinite(used) && Number.isFinite(total) && total > 0 && used >= 0 && used <= total
        ? 100 * used / total : null;
}

export function level(value, isMemory = false) {
    const shown = Math.round(value);
    if (!(shown > 60)) return "blue";
    if (!isMemory) return "violet";
    return shown >= 90 ? "red" : "amber";
}

export function selectGPU(devices, id) {
    return devices.find(device => device.id === id) ?? devices.reduce((best, device) =>
        !best || (reading(device.utilization) ?? -1) > (reading(best.utilization) ?? -1)
            ? device : best, undefined);
}

export function record(history, time, values, interrupted, interval) {
    while (history.length && history[0].time < time - windowMs) history.shift();
    const gap = interrupted || time - history.at(-1)?.time > interval * 2;
    history.push({ time, values, gap });
}

export function areaPath(line) {
    return line.split("M").slice(1).map(run => {
        const points = run.split("L");
        return `M${run}L${points.at(-1).split(",")[0]},100L${points[0].split(",")[0]},100Z`;
    }).join("");
}

export function historyPath(history, key, now) {
    let path = "";
    let connected = false;
    for (const { time, values, gap } of history) {
        const value = reading(values[key]);
        const x = (windowMs + time - now) / 1000;
        if (value === null || x < 0) {
            connected = false;
            continue;
        }
        path += `${connected && !gap ? "L" : "M"}${+x.toFixed(2)},${+(100 - value).toFixed(2)}`;
        connected = true;
    }
    return path;
}
