const form = document.getElementById("cpu");
const result = document.getElementById("result");
const chart = document.getElementById("chart");

function readJobs() {

    const inputs = form.querySelectorAll('input[type="number"]');

    const jobs = [];

    for (let i = 0; i < 3; i++) {

        jobs.push({
            name: "P" + (i + 1),
            arrival: inputs[2 * i].valueAsNumber,
            burst: inputs[2 * i + 1].valueAsNumber
        });

    }

    return jobs;
}

// 排程只產生區段和紀錄。比較時共用演算法，只畫出選取的甘特圖。
function summarize(jobs, blocks, log) {
    const finished = new Map();
    for (const block of blocks) {
        if (block.name !== "Idle") {
            // RR 可能多次執行同一行程，最後一段的結束時間才是完成時刻。
            finished.set(block.name, block.end);
        }
    }
    const waits = jobs.map(job => finished.get(job.name) - job.arrival - job.burst);
    const average = waits.reduce((sum, wait) => sum + wait, 0) / jobs.length;
    log += "平均等待時間 " + average.toFixed(2);
    return { blocks, log, finished, waits, average, time: blocks.at(-1).end };
}

function runSchedule(jobs, algorithm) {

    const remaining = jobs.slice();

    remaining.sort((a, b) => a.arrival - b.arrival);

    let time = 0;
    const blocks = [];
    let log = "";

    while (remaining.length > 0) {

        const start = Math.max(time, remaining[0].arrival);

        let index = 0;

        if (algorithm === "SJF") {
            index = findSJFIndex(remaining, start);
        }

        const job = remaining[index];

        remaining.splice(index, 1);
        const end = start + job.burst;
        const wait = start - job.arrival;

        if (start > time) {
            blocks.push({ name: "Idle", start: time, end: start });
            log += `Idle  ${time}～${start}\n`;
        }

        log += `${job.name}  ${start}～${end}  等待 ${wait}\n`;
        blocks.push({ name: job.name, start, end });
        time = end;

    }

    return summarize(jobs, blocks, log);
}

function findSJFIndex(remaining, start) {
    let best = 0;

    for (let i = 1; i < remaining.length; i++) {

        if (remaining[i].arrival > start) {
            break;
        }

        if (remaining[i].burst < remaining[best].burst) {
            best = i;
        }

    }

    return best;
}


function addArrivals(pending, ready, time) {

    while (pending.length > 0 && pending[0].arrival <= time) {

        const job = pending.shift();

        ready.push({ ...job, left: job.burst });

    }

}

function runRR(jobs, quantum) {

    // 檢查時間片是否為正整數
    if (!Number.isInteger(quantum) || quantum < 1) {

        // 顯示錯誤提示
        alert("時間片請輸入正整數");

        // 停止執行函式
        return;
    }

    // 複製原本的 Process 陣列
    const pending = jobs.slice();

    // 按照抵達時間由小到大排序
    pending.sort((a, b) => a.arrival - b.arrival);

    // 建立空的就緒佇列
    const ready = [];

    // CPU 時間從 0 開始
    let time = 0;

    const blocks = [];
    let log = "";

    // 還有尚未抵達或正在等待的行程就繼續
    while (pending.length > 0 || ready.length > 0) {

        // 如果目前沒有行程正在排隊
        if (ready.length === 0) {

            // 取得下一個行程的抵達時間
            const next = pending[0].arrival;

            // 判斷 CPU 是否需要閒置
            if (time < next) {

                // 記錄 Idle 區塊
                blocks.push({ name: "Idle", start: time, end: next });

                // 顯示 Idle 時間
                log += `Idle  ${time}～${next}\n`;

                // 將時間推進到下一個行程抵達時
                time = next;
            }

            // 將已抵達的行程加入佇列
            addArrivals(pending, ready, time);
        }

        // 取出 Ready Queue 中第一個行程
        const job = ready.shift();

        // 計算這一輪實際可以執行多久
        const duration = Math.min(quantum, job.left);

        // 計算這一輪的結束時間
        const end = time + duration;

        // 記錄這一輪的執行區間
        blocks.push({ name: job.name, start: time, end });

        // 顯示本輪執行區間
        log += `${job.name}  ${time}～${end}\n`;

        // 扣除已經執行的時間
        job.left -= duration;

        // 更新 CPU 目前時間
        time = end;

        // 先加入這一輪期間新抵達的行程
        addArrivals(pending, ready, time);

        // 判斷目前行程是否還沒完成
        if (job.left > 0) {

            // 尚未完成，重新放回隊尾
            ready.push(job);

        } else {

            // 已完成，計算總等待時間
            const wait = time - job.arrival - job.burst;

            // 顯示完成結果
            log += `${job.name} 完成，等待 ${wait}\n`;
        }

    }

    return summarize(jobs, blocks, log);
}

const quantum = document.getElementById("quantum");
const method = document.getElementById("method");
const state = document.getElementById("state");
const rows = document.getElementById("rows");
const jobsView = document.getElementById("jobs");
const showJobs = document.getElementById("show-jobs");
const showLog = document.getElementById("show-log");
const showCompare = document.getElementById("show-compare");
const compareView = document.getElementById("compare");
const methodButtons = document.querySelectorAll("#compare-rows button");
const theme = document.getElementById("theme");

// 每一格依實際執行時間分配寬度。數字只在區間的起點顯示一次。
function drawBlock(name, start, end) {
    const block = document.createElement("div");
    block.dataset.name = name;
    block.dataset.start = start;
    block.dataset.end = end;
    block.style.setProperty("--duration", end - start);

    const description = `${name}　${start}～${end}，持續 ${end - start} 個時間單位`;
    block.title = description;
    block.setAttribute("role", "img");
    block.setAttribute("aria-label", description);

    const bar = document.createElement("b");
    bar.textContent = name;
    const tick = document.createElement("small");
    tick.textContent = start;
    block.append(bar, tick);
    chart.append(block);
}

function showSummary(jobs, algorithm, summary) {
    const { time, average, blocks, finished, waits, log } = summary;
    result.textContent = log;
    chart.replaceChildren();
    for (const block of blocks) drawBlock(block.name, block.start, block.end);
    const shortest = Math.min(...blocks.map(block => block.end - block.start));
    // 短排程可在窄螢幕完整呈現，長排程保留時間刻度的空間。
    const minWidth = time <= 10 ? 29 : time <= 99 ? 36 : 48;
    chart.style.setProperty("--unit", minWidth / shortest + "px");
    const lastTick = document.createElement("small");
    lastTick.className = "end";
    lastTick.textContent = time;
    chart.lastElementChild.append(lastTick);

    rows.replaceChildren();
    for (const [index, job] of jobs.entries()) {
        const end = finished.get(job.name);
        const wait = waits[index];
        const row = rows.insertRow();
        const label = document.createElement("th");
        label.scope = "row";
        label.textContent = job.name;
        label.dataset.name = job.name;
        row.append(label);
        for (const value of [job.arrival, job.burst, end, wait]) {
            row.insertCell().textContent = value;
        }
    }

    document.getElementById("average").textContent = average.toFixed(2);
    document.getElementById("finish").textContent = time;
    document.getElementById("count").textContent = finished.size + " / " + jobs.length;
    const names = { FCFS: "FCFS", SJF: "SJF · 非搶先式", RR: "RR · 時間片 " + quantum.value };
    method.textContent = names[algorithm];
    state.textContent = "模擬完成";
    state.classList.remove("pending");
    chart.scrollLeft = 0;
    result.scrollTop = 0;
}

function updateMode() {
    const algorithm = form.elements.algorithm.value;
    quantum.disabled = algorithm !== "RR";
    const descriptions = {
        FCFS: "先到先服務，依抵達順序執行至完成。",
        SJF: "從已抵達的行程中選最短的，執行至完成。",
        RR: "輪流執行一個時間片，未完成就回到隊尾。"
    };
    document.getElementById("description").textContent = descriptions[algorithm];
}

function showComparison(summaries, selected, slice) {
    const best = Math.min(...Object.values(summaries).filter(Boolean).map(run => run.average));
    const leaders = [];
    for (const button of methodButtons) {
        const algorithm = button.dataset.method;
        const summary = summaries[algorithm];
        const cells = button.closest("tr").querySelectorAll("td");
        button.setAttribute("aria-pressed", String(algorithm === selected));
        const values = summary ? [...summary.waits, summary.average.toFixed(2)] : ["—", "—", "—", "—"];
        cells.forEach((cell, i) => { cell.textContent = values[i]; });
        const isBest = summary?.average === best;
        cells[3].classList.toggle("lowest", isBest);
        if (isBest) leaders.push(algorithm);
    }
    document.getElementById("insight").textContent = summaries.RR
        ? `RR 時間片 ${slice}。這組輸入的最低平均等待時間為 ${best.toFixed(2)}（${leaders.join("、")}）。`
        : "選取 RR 並填入正整數時間片，即可比較三種排程。";
}

function simulate() {
    const jobs = readJobs();
    const algorithm = form.elements.algorithm.value;
    const slice = quantum.valueAsNumber;
    // 切換到 FCFS 或 SJF 後，無效的時間片不應阻擋這兩種排程。
    const summaries = {
        FCFS: runSchedule(jobs, "FCFS"),
        SJF: runSchedule(jobs, "SJF"),
        RR: Number.isInteger(slice) && slice >= 1 ? runRR(jobs, slice) : null
    };
    showSummary(jobs, algorithm, summaries[algorithm]);
    showComparison(summaries, algorithm, slice);
}

form.onsubmit = function (event) {
    event.preventDefault();
    simulate();
    if (window.matchMedia("(max-width: 790px)").matches) {
        document.querySelector(".monitor").scrollIntoView({ block: "start" });
    }
};

for (const control of form.elements) {
    if (control.tagName !== "INPUT") continue;
    control.addEventListener("input", () => {
        updateMode();
        state.textContent = "待重新執行";
        state.classList.add("pending");
    });
}

function selectView(active) {
    for (const [button, view] of [[showJobs, jobsView], [showLog, result], [showCompare, compareView]]) {
        view.hidden = button !== active;
        button.setAttribute("aria-pressed", String(button === active));
    }
}

showJobs.onclick = () => selectView(showJobs);
showLog.onclick = () => selectView(showLog);
showCompare.onclick = () => {
    if (!form.reportValidity()) return;
    simulate();
    selectView(showCompare);
};
for (const button of methodButtons) {
    button.onclick = () => {
        form.elements.algorithm.value = button.dataset.method;
        updateMode();
        state.textContent = "待重新執行";
        state.classList.add("pending");
        form.requestSubmit();
    };
}

function loadExample(times, slice) {
    form.querySelectorAll('input[type="number"]').forEach((input, i) => {
        input.value = times[i];
    });
    form.elements.algorithm.value = "RR";
    quantum.value = slice;
    updateMode();
    selectView(showCompare);
    form.requestSubmit();
}
document.getElementById("sample-a").onclick = () => loadExample([0, 5, 1, 3, 2, 1], 2);
document.getElementById("sample-b").onclick = () => loadExample([1, 2, 5, 4, 5, 1], 1);
document.getElementById("reset").onclick = () => {
    form.reset();
    updateMode();
    selectView(showJobs);
    simulate();
};

function applyTheme(mode) {
    document.documentElement.dataset.theme = mode;
    const target = mode === "dark" ? "淺色模式" : "深色模式";
    theme.querySelector("span").textContent = target;
    theme.setAttribute("aria-label", "切換" + target);
}

let initialTheme = "dark";
try {
    if (localStorage.getItem("oslab-theme") === "light") initialTheme = "light";
} catch {
    // 關閉網站儲存空間時仍可切換配色。
}
applyTheme(initialTheme);
theme.onclick = () => {
    const mode = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    applyTheme(mode);
    try {
        localStorage.setItem("oslab-theme", mode);
    } catch {
        // 此次選擇只在目前頁面生效。
    }
};

updateMode();
simulate();
