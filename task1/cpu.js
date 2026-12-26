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
function runSchedule(jobs, algorithm) {

    const remaining = jobs.slice();

    remaining.sort((a, b) => a.arrival - b.arrival);

    let time = 0;
    let totalWait = 0;

    result.textContent = "";
    chart.replaceChildren();
    chart.scrollLeft = 0;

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
            drawBlock("Idle", time, start);
            result.textContent += `Idle  ${time}～${start}\n`;
        }

        result.textContent += `${job.name}  ${start}～${end}  等待 ${wait}\n`;
        drawBlock(job.name, start, end);
        totalWait += wait;
        time = end;

    }

    const average = totalWait / jobs.length;

    result.textContent += "平均等待時間 " + average.toFixed(2);
    return { time, average };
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

    // 初始化總等待時間
    let totalWait = 0;

    // 清除上一次的文字結果
    result.textContent = "";

    // 清除上一次的甘特圖
    chart.replaceChildren();
    chart.scrollLeft = 0;

    // 還有尚未抵達或正在等待的行程就繼續
    while (pending.length > 0 || ready.length > 0) {

        // 如果目前沒有行程正在排隊
        if (ready.length === 0) {

            // 取得下一個行程的抵達時間
            const next = pending[0].arrival;

            // 判斷 CPU 是否需要閒置
            if (time < next) {

                // 畫出 Idle 區塊
                drawBlock("Idle", time, next);

                // 顯示 Idle 時間
                result.textContent += `Idle  ${time}～${next}\n`;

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

        // 畫出本輪甘特圖
        drawBlock(job.name, time, end);

        // 顯示本輪執行區間
        result.textContent += `${job.name}  ${time}～${end}\n`;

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

            // 累加等待時間
            totalWait += wait;

            // 顯示完成結果
            result.textContent += `${job.name} 完成，等待 ${wait}\n`;
        }

    }

    // 計算平均等待時間
    const average = totalWait / jobs.length;

    // 顯示小數點後兩位
    result.textContent += "平均等待時間 " + average.toFixed(2);
    return { time, average };

}

const quantum = document.getElementById("quantum");
const method = document.getElementById("method");
const state = document.getElementById("state");
const rows = document.getElementById("rows");
const jobsView = document.getElementById("jobs");
const showJobs = document.getElementById("show-jobs");
const showLog = document.getElementById("show-log");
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
    const { time, average } = summary;
    const blocks = Array.from(chart.children);
    const shortest = Math.min(...blocks.map(block => block.dataset.end - block.dataset.start));
    // 短排程可在窄螢幕完整呈現，長排程保留時間刻度的空間。
    const minWidth = time <= 10 ? 29 : time <= 99 ? 36 : 48;
    chart.style.setProperty("--unit", minWidth / shortest + "px");
    const lastTick = document.createElement("small");
    lastTick.className = "end";
    lastTick.textContent = time;
    chart.lastElementChild.append(lastTick);

    // 同一行程在 RR 可能有很多段，最後一段的結束時間才是完成時間。
    const finished = new Map();
    for (const block of blocks) {
        if (block.dataset.name !== "Idle") {
            finished.set(block.dataset.name, Number(block.dataset.end));
        }
    }

    rows.replaceChildren();
    for (const job of jobs) {
        const end = finished.get(job.name);
        const wait = end - job.arrival - job.burst;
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

function simulate() {
    const jobs = readJobs();
    const algorithm = form.elements.algorithm.value;
    const summary = algorithm === "RR"
        ? runRR(jobs, quantum.valueAsNumber)
        : runSchedule(jobs, algorithm);
    if (summary) showSummary(jobs, algorithm, summary);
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

function selectView(logVisible) {
    jobsView.hidden = logVisible;
    result.hidden = !logVisible;
    showJobs.setAttribute("aria-pressed", String(!logVisible));
    showLog.setAttribute("aria-pressed", String(logVisible));
}

showJobs.onclick = () => selectView(false);
showLog.onclick = () => selectView(true);
document.getElementById("reset").onclick = () => {
    form.reset();
    updateMode();
    selectView(false);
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
