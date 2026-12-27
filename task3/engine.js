"use strict";

// 每步記住被選頁框的上一個時間，方便回看時說明當下的決策。
function simulate(pages, capacity, policy) {
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 8) {
        throw new RangeError("頁框數量須為 1 到 8 的整數。");
    }
    if (policy !== "FIFO" && policy !== "LRU") {
        throw new Error("請選擇 FIFO 或 LRU。");
    }
    const frames = Array(capacity).fill(null);
    const loaded = Array(capacity).fill(0);
    const used = Array(capacity).fill(0);
    const priority = policy === "FIFO" ? loaded : used;
    let hits = 0;
    let faults = 0;

    return pages.map((page, index) => {
        const step = index + 1;
        let slot = frames.indexOf(page);
        const hit = slot !== -1;
        if (!hit) {
            slot = frames.indexOf(null);
            if (slot === -1) slot = priority.indexOf(Math.min(...priority));
        }
        const victim = hit ? null : frames[slot];
        const previousLoad = loaded[slot];
        const previousUse = used[slot];
        if (hit) {
            hits++;
        } else {
            faults++;
            frames[slot] = page;
            loaded[slot] = step;
        }
        // 命中會改變 LRU 的最近使用時間，但不改變 FIFO 的載入時間。
        used[slot] = step;
        return { page, hit, hits, faults, step, slot, victim, previousLoad, previousUse,
            frames: frames.slice() };
    });
}

if (typeof module !== "undefined" && module.exports) module.exports = { simulate };
