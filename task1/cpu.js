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

        // 只保留已抵達的行程。穩定排序讓同長度時保有原本抵達順序。
        const queue = remaining.filter(job => job.arrival <= start);
        if (algorithm === "SJF") queue.sort((a, b) => a.burst - b.burst);
        const job = queue[0];
        remaining.splice(remaining.indexOf(job), 1);
        const end = start + job.burst;
        const wait = start - job.arrival;

        if (start > time) {
            blocks.push({ name: "Idle", start: time, end: start });
            log += `Idle  ${time}～${start}\n`;
        }

        log += `${job.name}  ${start}～${end}  等待 ${wait}\n`;
        blocks.push({
            name: job.name, start, end,
            queue: queue.map(item => ({ name: item.name, left: item.burst, arrival: item.arrival }))
        });
        time = end;

    }

    return summarize(jobs, blocks, log);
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

        // 先記錄派送前的快照，之後扣掉執行時間時不會改寫過去的佇列。
        const queue = ready.map(({ name, left, arrival }) => ({ name, left, arrival }));
        // 取出 Ready Queue 中第一個行程
        const job = ready.shift();

        // 計算這一輪實際可以執行多久
        const duration = Math.min(quantum, job.left);

        // 計算這一輪的結束時間
        const end = time + duration;

        // 記錄這一輪的執行區間
        blocks.push({ name: job.name, start: time, end, queue });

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

// 每一格依實際執行時間分配寬度。數字只在區間的起點顯示一次。
function drawBlock({ name, start, end }, index) {
    const block = document.createElement("div");
    block.dataset.name = name;
    block.dataset.start = start;
    block.dataset.end = end;
    block.style.setProperty("--duration", end - start);

    const description = `${name}　${start}～${end}，持續 ${end - start} 個時間單位`;
    const select = document.createElement("button");
    select.type = "button";
    select.title = description + "，點選查看佇列";
    select.setAttribute("aria-label", description);
    select.setAttribute("aria-pressed", "false");
    select.tabIndex = -1;
    select.onclick = () => selectBlock(index);
    select.onkeydown = event => {
        const keys = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: segments.length - 1 };
        if (!Object.hasOwn(keys, event.key)) return;
        event.preventDefault();
        selectBlock(keys[event.key]);
        chart.children[current].firstElementChild.focus({ preventScroll: true });
    };

    const bar = document.createElement("b");
    const label = document.createElement("span");
    label.textContent = name;
    bar.append(label);
    const tick = document.createElement("small");
    tick.textContent = start;
    select.append(bar);
    block.append(select, tick);
    chart.append(block);
}

const scrub = document.getElementById("cpu-scrub");
const playSegments = document.getElementById("cpu-play");
const prevSegment = document.getElementById("cpu-prev");
const nextSegment = document.getElementById("cpu-next");
let segments = [];
let activeAlgorithm;
let current = 0;
let playback = null;

function explainDispatch(block, previous) {
    const { name, start, end, queue } = block;
    if (name === "Idle") return `目前沒有行程可執行，CPU 閒置 ${end - start} 單位，直到時間 ${end} 有行程抵達。`;
    if (activeAlgorithm === "RR") {
        // 加入同一時間抵達的行程後，才會把上一輪未完成的行程放回隊尾。
        const atBoundary = queue.filter(job => job.arrival === start);
        const returned = previous?.queue && previous.queue[0].left > previous.end - previous.start;
        const reason = returned && atBoundary.length
            ? `${atBoundary.map(job => job.name).join("、")} 在時間 ${start} 抵達，比排回隊尾的 ${previous.name} 早入隊。`
            : "";
        const left = queue[0].left - (end - start);
        return reason + `隊首 ${name} 執行 ${end - start} 單位` +
            (left ? `，剩 ${left}，排回隊尾。` : "後完成。");
    }
    const tied = queue.length > 1 && queue[0].arrival === queue[1].arrival;
    let rule;
    if (queue.length === 1) rule = "只有這個行程就緒";
    else if (activeAlgorithm === "FCFS") rule = tied ? "同時抵達，依輸入順序" : "最早抵達";
    else if (queue[0].left < queue[1].left) rule = "執行時間最短";
    else rule = tied ? "同長度且同時抵達，依輸入順序" : "同長度，先抵達者優先";
    return `${rule}，由 ${name} 執行 ${end - start} 單位直到完成。`;
}

function drawQueue(block) {
    const list = document.getElementById("cpu-queue");
    list.replaceChildren();
    if (!block.queue) {
        list.textContent = "空佇列";
        return;
    }
    for (const job of block.queue) {
        const item = document.createElement("span");
        item.dataset.name = job.name;
        item.setAttribute("role", "listitem");
        const label = document.createElement("b");
        label.textContent = job.name;
        item.append(label, "剩 " + job.left);
        list.append(item);
    }
}

function updateControls() {
    prevSegment.disabled = current === 0;
    nextSegment.disabled = current === segments.length - 1;
    playSegments.textContent = playback !== null ? "暫停" : nextSegment.disabled ? "重播" : "播放";
}

function stopPlayback() {
    clearInterval(playback);
    playback = null;
    updateControls();
}

function markPending() {
    stopPlayback();
    document.getElementById("cpu-pending").hidden = false;
    state.textContent = "待重新執行";
    state.classList.add("pending");
}

function selectBlock(index, automatic = false) {
    if (!automatic) stopPlayback();
    const prior = chart.children[current]?.firstElementChild;
    if (prior) {
        prior.setAttribute("aria-pressed", "false");
        prior.tabIndex = -1;
    }
    current = Math.max(0, Math.min(index, segments.length - 1));
    const block = segments[current];
    const selected = chart.children[current].firstElementChild;
    selected.setAttribute("aria-pressed", "true");
    selected.tabIndex = 0;

    // 長排程只捲動時間軸。極長區段讓起點保持可見。
    const bounds = chart.getBoundingClientRect();
    const rect = selected.getBoundingClientRect();
    if (rect.left < bounds.left || rect.right > bounds.right) {
        chart.scrollLeft += rect.left - bounds.left - Math.max(0, (bounds.width - rect.width) / 2);
    }
    scrub.value = current + 1;
    const interval = `${block.name} · ${block.start}–${block.end}`;
    scrub.setAttribute("aria-valuetext", `第 ${current + 1} 段，${interval}`);
    document.getElementById("cpu-position").textContent = `${current + 1} / ${segments.length}`;
    document.getElementById("cpu-time").textContent = interval;
    drawQueue(block);
    document.getElementById("cpu-why").textContent = explainDispatch(block, segments[current - 1]);
    if (current === segments.length - 1) stopPlayback();
    else updateControls();
}

scrub.oninput = () => selectBlock(scrub.valueAsNumber - 1);
prevSegment.onclick = () => selectBlock(current - 1);
nextSegment.onclick = () => selectBlock(current + 1);
playSegments.onclick = () => {
    if (playback !== null) return stopPlayback();
    if (current === segments.length - 1) selectBlock(0);
    playback = setInterval(() => selectBlock(current + 1, true), 1800);
    updateControls();
};
document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopPlayback();
});

function showSummary(jobs, algorithm, summary) {
    const { time, average, blocks, finished, waits, log } = summary;
    result.textContent = log;
    chart.replaceChildren();
    blocks.forEach(drawBlock);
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
    const names = { FCFS: "FCFS", SJF: "SJF · 非搶先式", RR: "RR · 時間片 " + quantum.valueAsNumber };
    method.textContent = names[algorithm];
    state.textContent = "模擬完成";
    state.classList.remove("pending");
    chart.scrollLeft = 0;
    result.scrollTop = 0;
    document.getElementById("cpu-pending").hidden = true;
    segments = blocks;
    activeAlgorithm = algorithm;
    scrub.max = blocks.length;
    selectBlock(0);
}

function updateMode() {
    const algorithm = form.elements.algorithm.value;
    quantum.disabled = algorithm !== "RR";
    validateTimes();
    const descriptions = {
        FCFS: "先到先服務，依抵達順序執行至完成。",
        SJF: "從已抵達的行程中選最短的，執行至完成。",
        RR: "輪流執行一個時間片，未完成就回到隊尾。"
    };
    document.getElementById("description").textContent = descriptions[algorithm];
}

// 轉成 Number 前先檢查原始文字，避免極小的小數位被捨去。
function exactInteger(field) {
    return /^-?\d+(?:\.0+)?$/.test(field.value) && Number.isSafeInteger(field.valueAsNumber);
}

// form.elements 包含表格外的時間片，切換演算法或重設時一起更新。
function validateTimes() {
    for (const field of form.elements) {
        if (field.type !== "number") continue;
        const invalid = !field.disabled && field.value !== "" && !exactInteger(field);
        const label = field === quantum ? "時間片" : field.getAttribute("aria-label");
        const range = field === quantum ? "1～" + Number.MAX_SAFE_INTEGER : field.min + "～" + field.max;
        field.setCustomValidity(invalid ? label + "請輸入 " + range + " 的整數，不使用科學記號。" : "");
    }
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
    validateTimes();
    if (!form.reportValidity()) return false;
    const jobs = readJobs();
    const algorithm = form.elements.algorithm.value;
    const slice = quantum.valueAsNumber;
    // 切換到 FCFS 或 SJF 後，無效的時間片不應阻擋這兩種排程。
    const summaries = {
        FCFS: runSchedule(jobs, "FCFS"),
        SJF: runSchedule(jobs, "SJF"),
        RR: exactInteger(quantum) && slice >= 1 ? runRR(jobs, slice) : null
    };
    showSummary(jobs, algorithm, summaries[algorithm]);
    showComparison(summaries, algorithm, slice);
    return true;
}

form.onsubmit = function (event) {
    event.preventDefault();
    if (!simulate()) return;
    if (window.matchMedia("(max-width: 790px)").matches) {
        document.querySelector(".monitor").scrollIntoView({ block: "start" });
    }
};

for (const control of form.elements) {
    if (control.tagName !== "INPUT") continue;
    control.addEventListener("input", () => {
        updateMode();
        markPending();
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
    if (simulate()) selectView(showCompare);
};
for (const button of methodButtons) {
    button.onclick = () => {
        form.elements.algorithm.value = button.dataset.method;
        updateMode();
        markPending();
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

updateMode();
if (location.hash === "#practice") {
    document.getElementById("sample-a").click();
    selectBlock(1);
    document.querySelector(".monitor").scrollIntoView({ block: "start" });
} else {
    simulate();
}

// 瀏覽器返回時可能在腳本執行後才還原欄位，避免新設定配上預設的甘特圖。
function inputSnapshot() {
    return [form.elements.algorithm.value, ...Array.from(form.elements)
        .filter(field => field.type === "number").map(field => field.value)].join("|");
}
const initialInputs = inputSnapshot();
window.addEventListener("pageshow", event => {
    if (event.persisted) return;
    if (inputSnapshot() === initialInputs) {
        // 上一頁也可能只還原滑桿，需同步高亮區段、佇列與解說。
        if (scrub.valueAsNumber !== current + 1) selectBlock(scrub.valueAsNumber - 1);
        return;
    }
    updateMode();
    if (form.checkValidity()) simulate();
    else {
        selectBlock(current);
        markPending();
    }
});
