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

    revealStep(matrix.querySelector('[aria-current="step"]'));
}

// 回看或用 Shift+Tab 向前移動時，避免固定的頁框標籤遮住焦點。
function revealStep(selected) {
    if (!selected) return;
    const current = selected.getBoundingClientRect();
    const left = matrix.firstElementChild.getBoundingClientRect().right;
    const right = matrix.getBoundingClientRect().right;
    if (current.right > right) matrix.scrollLeft += current.right - right + 4;
    if (current.left < left) matrix.scrollLeft -= left - current.left + 4;
}

matrix.addEventListener("focusin", event => {
    if (event.target.matches(".column:focus-visible")) revealStep(event.target);
});
window.addEventListener("resize", () => revealStep(
    matrix.querySelector(".column:focus-visible") || matrix.querySelector('[aria-current="step"]')
));

function explain(policy, e) {
    const frame = "Frame " + (e.slot + 1);
    if (e.hit) {
        const detail = policy === "FIFO"
            ? `上次載入是在第 ${e.previousLoad} 步，命中不改變進入順序。`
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
    const criterion = runs[0].size === runs[1].size ? "頁框內容" : "命中狀態";
    el("diverge").textContent = split
        ? `看第 ${split} 步的${criterion}差異`
        : `每一步的${criterion}都相同`;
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

function run(preserveStep = false) {
    stop();
    const size = Number(capacity.value);
    let values;
    try {
        values = parsePages(input.value);
        if (size === 8 && mode.value !== "both") throw new Error("加一格模式請選 1～7 格。");
    } catch (error) {
        notice.textContent = error.message + " 下方結果未套用目前的輸入。";
        notice.className = "error";
        if (runs) render();
        return false;
    }
    const policy = mode.value === "lru" ? "LRU" : "FIFO";
    const comparing = mode.value === "both";
    // 以相同設定打開趨勢圖時只暫停。若輸入已更動，矩陣與趨勢圖一起更新。
    const unchanged = preserveStep && runs && runs[0].size === size && runs[0].policy === policy
        && (runs[0].size === runs[1].size) === comparing && values.join() === pages.join();
    pages = values;
    runs = [makeRun(policy, size), comparing ? makeRun("LRU", size) : makeRun(policy, size + 1)];
    // 同格數比較框內資料，加一格時比較命中狀態，排除陣列長度的影響。
    split = 1 + runs[0].data.findIndex((e, i) => {
        const other = runs[1].data[i];
        return comparing ? e.frames.some((value, j) => value !== other.frames[j]) : e.hit !== other.hit;
    });
    notice.className = "";
    notice.textContent = pages.length + " 筆存取";
    buildMatrix();
    seek(unchanged ? cursor : pages.length);
    return true;
}

el("config").onsubmit = event => { event.preventDefault(); run(); };
el("config").oninput = () => {
    stop();
    play.textContent = cursor === pages.length ? "重播" : "播放";
    notice.className = "pending";
    notice.textContent = "待重新執行，下方結果未套用目前的輸入。";
};
function loadSample(name) {
    input.value = samples[name];
    capacity.value = "3";
    mode.value = name === "belady" ? "fifo" : "both";
    run();
}
el("example").onclick = () => loadSample("example");
el("reset").onclick = () => {
    el("speed").value = "1";
    loadSample("example");
};
el("belady").onclick = () => loadSample("belady");
el("previous").onclick = () => seek(cursor - 1);
el("next").onclick = () => seek(cursor + 1);
el("diverge").onclick = () => seek(split);
function startPlayback() {
    stop();
    timer = setInterval(() => {
        cursor++;
        if (cursor === pages.length) stop();
        render();
    }, 1000 / Number(el("speed").value));
    render();
}
play.onclick = () => {
    if (timer !== null) return seek(cursor);
    if (cursor === pages.length) cursor = 1;
    startPlayback();
};
document.addEventListener("visibilitychange", () => {
    if (document.hidden && timer !== null) seek(cursor);
});
el("speed").onchange = () => {
    if (timer !== null) startPlayback();
};

// 趨勢圖共用原本的置換引擎。每個容量都重新跑完整序列，不受播放位置影響。
const trendDialog = el("trendDialog");
function showTrend() {
    if (!run(true)) {
        notice.scrollIntoView({ block: "nearest" });
        return;
    }
    const series = Array.from({ length: 8 }, (_, i) => ({
        size: i + 1,
        fifo: simulate(pages, i + 1, "FIFO").at(-1).faults,
        lru: simulate(pages, i + 1, "LRU").at(-1).faults
    }));
    const anomalies = series.filter((s, i) => i > 0 && s.fifo > series[i - 1].fifo);
    const chart = el("trendChart");
    const max = Math.max(...series.map(s => Math.max(s.fifo, s.lru)));
    el("trendCount").textContent = pages.length + " 筆存取";
    el("trendPages").textContent = pages.join(" ");
    chart.innerHTML = `
        <div class="trend-labels" aria-hidden="true">
            <span class="scale"><span>缺頁</span><b>${max}</b><b>0</b></span>
            <span>頁框</span><span class="fifo-value">FIFO</span><span class="lru-value">LRU</span>
        </div>`;
    for (const s of series) {
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.capacity = s.size;
        const rising = anomalies.includes(s);
        button.classList.toggle("rising", rising);
        const note = rising ? "，FIFO 比少一格時缺頁更多" : "";
        button.setAttribute("aria-label", `比較 ${s.size} 格，FIFO 缺頁 ${s.fifo} 次，LRU 缺頁 ${s.lru} 次${note}`);
        button.innerHTML = `
            <span class="bars" aria-hidden="true">
                <i style="height: ${s.fifo / max * 100}%"></i>
                <i style="height: ${s.lru / max * 100}%"></i>
            </span>
            <span class="trend-size">${s.size}${rising ? "↑" : ""}</span>
            <span class="fifo-value">${s.fifo}</span><span class="lru-value">${s.lru}</span>`;
        button.onclick = () => compareTrend(s.size, "both");
        chart.append(button);
    }

    const status = el("trendStatus");
    const links = el("anomalyLinks");
    links.replaceChildren();
    status.classList.toggle("fault", anomalies.length > 0);
    status.textContent = anomalies.length ? "FIFO 出現 Belady 異常" : "這組序列未出現 Belady 異常";
    const differences = series.filter(s => s.fifo !== s.lru);
    let summary;
    if (anomalies.length) {
        summary = "↑ 表示頁框多一格，FIFO 的缺頁次數反而上升。點下方按鈕逐步對照。";
    } else if (!differences.length) {
        summary = "每一種頁框數下，兩種策略的總缺頁次數都相同。次數相同仍可能換掉不同的頁。";
    } else {
        const largest = differences.reduce((a, b) =>
            Math.abs(a.fifo - a.lru) >= Math.abs(b.fifo - b.lru) ? a : b);
        const cheaper = largest.fifo < largest.lru ? "FIFO" : "LRU";
        summary = `從 1 格增至 8 格，兩種策略的缺頁次數都沒有增加。兩者在 ${largest.size} 格時差距最大，${cheaper} 少 ${Math.abs(largest.fifo - largest.lru)} 次缺頁。`;
    }
    el("trendSummary").textContent = summary;
    for (const s of anomalies) {
        const before = series[s.size - 2];
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.anomaly = before.size;
        button.textContent = `比較 ${before.size} → ${s.size} 格　缺頁 ${before.fifo} → ${s.fifo} 次`;
        button.onclick = () => compareTrend(before.size, "fifo");
        links.append(button);
    }
    trendDialog.showModal();
    trendDialog.scrollTop = 0;
}

function compareTrend(size, comparison) {
    trendDialog.close();
    capacity.value = String(size);
    mode.value = comparison;
    run();
    el("sequence").focus({ preventScroll: true });
    const panel = document.querySelector(".playback");
    panel.scrollIntoView({ block: panel.offsetHeight > innerHeight ? "start" : "nearest" });
}
el("trend").onclick = showTrend;
el("closeTrend").onclick = () => trendDialog.close();

run();
// 上一頁／下一頁可能在腳本執行後才還原表單。用還原的設定同步矩陣。
window.addEventListener("pageshow", event => {
    if (event.persisted) return;
    if (location.hash === "#practice") {
        loadSample("belady");
        showTrend();
    } else if (input.value !== input.defaultValue || capacity.value !== "3" || mode.value !== "both") {
        run();
    }
});
