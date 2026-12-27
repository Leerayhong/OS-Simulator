"use strict";
const el = id => document.getElementById(id);
const input = el("pages");
const capacity = el("frames");
const mode = el("comparison");
const matrix = el("matrix");
const notice = el("notice");
const play = el("play");
const samples = {
    example: "1 2 3 1 4 1",
    belady: "1 2 3 4 1 2 5 1 2 3 4 5"
};
let pages, runs, cursor, split, timer = null;

function parsePages(raw) {
    const error = "請輸入 1～40 個頁碼，每個頁碼須為 0～999 的整數。";
    const text = raw.trim().replaceAll("，", ",");
    if (!/^\d{1,3}(?:(?:\s*,\s*|\s+)\d{1,3})*$/.test(text)) throw new Error(error);
    const values = text.split(/[,\s]+/).map(Number);
    if (values.length > 40) throw new Error(error);
    return values;
}

function makeRun(policy, size) {
    return { policy, size, label: policy + " · " + size + " 格", data: simulate(pages, size, policy) };
}

function buildMatrix() {
    matrix.replaceChildren();
    matrix.style.setProperty("--steps", pages.length);
    const axis = document.createElement("div");
    axis.className = "axis";
    axis.setAttribute("aria-hidden", "true");
    function label(text, type) {
        const cell = document.createElement("span");
        cell.textContent = text;
        cell.className = type;
        axis.append(cell);
    }
    label("步驟", "tick");
    label("存取頁", "ref");
    for (const run of runs) {
        for (let i = 0; i < run.size; i++) label("Frame " + (i + 1), "frame");
        label(run.label, "outcome");
    }
    matrix.append(axis);
    for (const [i, page] of pages.entries()) {
        const column = document.createElement("button");
        column.type = "button";
        column.className = "column";
        column.dataset.step = i + 1;
        column.onclick = () => seek(i + 1);
        column.innerHTML = `<span class="tick">${i + 1}</span><span class="ref">${page}</span>`;
        for (const run of runs) {
            for (const value of run.data[i].frames) {
                const cell = document.createElement("span");
                cell.className = "frame";
                cell.textContent = value ?? "–";
                if (value === null) cell.classList.add("empty");
                column.append(cell);
            }
            const flag = document.createElement("span");
            flag.className = "outcome";
            column.append(flag);
        }
        matrix.append(column);
    }
    matrix.scrollLeft = 0;
}

function paintColumns() {
    const columns = matrix.querySelectorAll(".column");
    columns.forEach((column, i) => {
        const visible = i < cursor;
        const current = i + 1 === cursor;
        const mismatched = runs[0].data[i].hit !== runs[1].data[i].hit;
        const cells = column.children;
        column.classList.toggle("future", !visible);
        column.classList.toggle("mismatch", visible && mismatched);
        if (current) column.setAttribute("aria-current", "step");
        else column.removeAttribute("aria-current");
        let description = `第 ${i + 1} 步，存取頁 ${pages[i]}`;
        let offset = 2;
        for (const run of runs) {
            const event = run.data[i];
            const type = event.hit ? "hit" : "fault";
            event.frames.forEach((_, slot) => {
                const cell = cells[offset++];
                cell.classList.toggle("access", event.slot === slot && visible);
                cell.classList.toggle("hit", event.hit && visible && event.slot === slot);
                cell.classList.toggle("fault", !event.hit && visible && event.slot === slot);
            });
            const flag = cells[offset++];
            flag.className = visible ? "outcome " + type : "outcome";
            flag.textContent = visible ? (event.hit ? "H" : "F") : "·";
            if (visible) description += `。${run.label}，${event.hit ? "命中" : "缺頁"}，頁框 ${event.frames.map(n => n ?? "空").join("、")}`;
        }
        column.setAttribute("aria-label", description);
        column.title = description + "。點選查看這一步";
    });

    // 只捲動表格，讓頁框標籤留在左側，頁面本身不跟著跳動。
    const current = columns[cursor - 1].getBoundingClientRect();
    const left = matrix.firstElementChild.getBoundingClientRect().right;
    const right = matrix.getBoundingClientRect().right;
    if (current.right > right) matrix.scrollLeft += current.right - right + 4;
    if (current.left < left) matrix.scrollLeft -= left - current.left + 4;
}

function explain(policy, e) {
    const frame = "Frame " + (e.slot + 1);
    if (e.hit) {
        const detail = policy === "FIFO"
            ? `最初在第 ${e.previousLoad} 步載入，命中不改變進入順序。`
            : `最近使用時間由第 ${e.previousUse} 步更新為第 ${e.step} 步。`;
        return `頁 ${e.page} 已在 ${frame}。${detail}`;
    }
    if (e.victim === null) return `${frame} 是空的，直接載入頁 ${e.page}。這仍算一次缺頁。`;
    const reason = policy === "FIFO"
        ? `第 ${e.previousLoad} 步載入的頁 ${e.victim} 最早進入記憶體。`
        : `頁 ${e.victim} 上次使用在第 ${e.previousUse} 步，距今最久。`;
    return reason + `${frame} 由 ${e.victim} 換成 ${e.page}。`;
}

function renderRun(panel, run) {
    const event = run.data[cursor - 1];
    const badge = panel.querySelector(".badge");
    panel.querySelector("h2").textContent = run.label;
    badge.textContent = `第 ${cursor} 步 · ${event.hit ? "命中" : "缺頁"}`;
    badge.className = "badge " + (event.hit ? "hit" : "fault");
    panel.querySelector(".hits").textContent = event.hits;
    panel.querySelector(".faults").textContent = event.faults;
    panel.querySelector(".rate").textContent = (100 * event.hits / cursor).toFixed(1) + "%";
    panel.querySelector("p").textContent = explain(run.policy, event);
}

function conclusion() {
    const [a, b] = runs;
    const diff = b.data[cursor - 1].faults - a.data[cursor - 1].faults;
    const final = cursor === pages.length;
    let text;
    if (a.size !== b.size) {
        const changed = a.data.slice(0, cursor).filter((x, i) => x.hit !== b.data[i].hit);
        text = changed.length
            ? "命中狀態不同的步驟為 " + changed.map(x => x.step).join("、") + "。"
            : "到這一步為止，增加頁框沒有改變各次命中結果。";
        if (final && diff > 0) {
            text = `發生 Belady 異常，多一格反而多 ${diff} 次缺頁。` + text;
        } else if (final && diff < 0) {
            text = `多一格減少 ${-diff} 次缺頁。` + text;
        }
    } else if (split > 0 && cursor >= split) {
        text = `第 ${split} 步首次選擇不同的頁框。FIFO 比載入時間，LRU 比上次使用時間。`;
    } else {
        text = "兩種策略目前的頁框相同。命中時，只有 LRU 會更新置換的優先順序。";
    }
    el("difference").textContent = diff === 0 ? "缺頁次數相同"
        : `${a.size === b.size ? (diff > 0 ? a.policy : b.policy) : (diff > 0 ? a.size : b.size) + " 格"} 少 ${Math.abs(diff)} 次缺頁`;
    el("message").textContent = text;
}

function render() {
    const end = cursor === pages.length;
    el("position").textContent = cursor + " / " + pages.length;
    el("previous").disabled = cursor === 1;
    el("next").disabled = end;
    el("diverge").disabled = !split;
    el("diverge").textContent = split ? "看第 " + split + " 步的差異" : "本組無差異";
    play.textContent = timer !== null ? "暫停" : end ? "重播" : "播放";
    play.disabled = pages.length < 2;
    paintColumns();
    renderRun(el("first"), runs[0]);
    renderRun(el("second"), runs[1]);
    conclusion();
}
function stop() {
    clearInterval(timer);
    timer = null;
}
function seek(step) {
    stop();
    cursor = Math.max(1, Math.min(step, pages.length));
    render();
}

function run() {
    stop();
    const size = Number(capacity.value);
    let values;
    try {
        values = parsePages(input.value);
        if (size === 8 && mode.value !== "both") throw new Error("加一格模式請選 1～7 格。");
    } catch (error) {
        notice.textContent = error.message + " 下方保留上次結果。";
        notice.className = "error";
        render();
        return;
    }
    pages = values;
    const policy = mode.value === "lru" ? "LRU" : "FIFO";
    const comparing = mode.value === "both";
    runs = [makeRun(policy, size), comparing ? makeRun("LRU", size) : makeRun(policy, size + 1)];
    // 同格數比較框內資料，加一格時比較命中狀態，排除陣列長度的影響。
    split = 1 + runs[0].data.findIndex((e, i) => {
        const other = runs[1].data[i];
        return comparing ? e.frames.some((value, j) => value !== other.frames[j]) : e.hit !== other.hit;
    });
    notice.className = "";
    notice.textContent = pages.length + " 筆存取";
    buildMatrix();
    seek(pages.length);
}

el("config").onsubmit = event => { event.preventDefault(); run(); };
el("config").oninput = () => {
    stop();
    play.textContent = cursor === pages.length ? "重播" : "播放";
    notice.className = "pending";
    notice.textContent = "待重新執行，下方為上次結果。";
};
function loadSample(name) {
    input.value = samples[name];
    capacity.value = "3";
    mode.value = name === "belady" ? "fifo" : "both";
    run();
}
el("example").onclick = el("reset").onclick = () => loadSample("example");
el("belady").onclick = () => loadSample("belady");
el("previous").onclick = () => seek(cursor - 1);
el("next").onclick = () => seek(cursor + 1);
el("diverge").onclick = () => seek(split);
play.onclick = () => {
    if (timer !== null) return seek(cursor);
    if (cursor === pages.length) cursor = 1;
    timer = setInterval(() => {
        cursor++;
        if (cursor === pages.length) stop();
        render();
    }, 1000);
    render();
};

function setTheme(value) {
    document.documentElement.dataset.theme = value;
    const label = value === "dark" ? "淺色模式" : "深色模式";
    el("theme").querySelector("span").textContent = label;
    el("theme").setAttribute("aria-label", "切換" + label);
}
try { setTheme(localStorage.getItem("oslab-theme") === "light" ? "light" : "dark"); }
catch { setTheme("dark"); }
el("theme").onclick = () => {
    const theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    setTheme(theme);
    try { localStorage.setItem("oslab-theme", theme); } catch { /* 停用儲存時仍可切換 */ }
};
run();
