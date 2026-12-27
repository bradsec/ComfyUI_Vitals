import test from "node:test";
import assert from "node:assert/strict";
import { level, percent, memory, selectGPU, historyPath, areaPath, record } from "../js/vitals_core.js";

test("missing readings stay distinct from idle", () => {
    for (const value of [null, undefined, NaN, -1, 101, "0"]) assert.equal(percent(value), "--");
    assert.equal(percent(0), "0%");
    assert.equal(percent(8.8), "9%");
    assert.equal(memory(null, 10), null);
    assert.equal(memory(1, 0), null);
    assert.equal(memory(11, 10), null);
    assert.equal(memory(9, 10), 90);
});

test("only memory warns", () => {
    assert.equal(level(60), "blue");
    assert.equal(level(61), "violet");
    assert.equal(level(100), "violet");
    assert.equal(level(89.4, true), "amber");
    assert.equal(level(89.6, true), "red", "colour must match the 90% shown");
    assert.equal(level(90, true), "red");
});

test("selection overrides busiest device, missing sensors rank below idle", () => {
    const devices = [null, 0, 75].map((utilization, id) => ({id: String(id), utilization}));
    assert.equal(selectGPU(devices, "all"), devices[2]);
    assert.equal(selectGPU(devices, "0"), devices[0]);
    assert.equal(selectGPU(devices.slice(0, 2), "9"), devices[1]);
    assert.equal(selectGPU([], "all"), undefined);
});

test("five minutes use elapsed time, with gaps after stops, delays and missing data", () => {
    const history = [];
    for (const time of [0, 1000, 2000, 3000, 4000, 5000, 301000]) {
        record(history, time, {cpu: time === 4000 ? null : 25}, time === 3000, 1000);
    }
    assert.equal(history.length, 6);
    assert.equal(historyPath(history, "cpu", 301000), "M0,75L1,75M2,75M4,75M300,75");
    assert.equal(historyPath(history, "gpu", 301000), "");
});

test("each run of the graph is filled down to zero, leaving gaps empty", () => {
    assert.equal(areaPath("M0,75L1,50M4,20"), "M0,75L1,50L1,100L0,100ZM4,20L4,100L4,100Z");
    assert.equal(areaPath(""), "");
});
