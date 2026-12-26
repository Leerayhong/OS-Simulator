const form = document.getElementById("cpu");
const result = document.getElementById("result");
const chart = document.getElementById("chart");

function readJobs() {

    const inputs = form.querySelectorAll("input");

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
}
form.onsubmit = function (event) {

    event.preventDefault();

    const jobs = readJobs();

    const algorithm = event.submitter.value;
    if (algorithm === "RR") {

    const quantum = document.getElementById("quantum").valueAsNumber;

    runRR(jobs, quantum);

    } else {

        runSchedule(jobs, algorithm);

    }

};
chart.style.display = "flex";
chart.style.overflowX = "auto";
chart.style.margin = "16px 0";

function drawBlock(name, start, end) {
    const colors = {
        P1: "#2563eb",
        P2: "#7c3aed",
        P3: "#047857",
        Idle: "#586579"
    };

    const block = document.createElement("div");
    const duration = end - start;

    block.style.flex = "0 0 " + duration * 64 + "px";
    block.style.backgroundColor = colors[name];
    block.style.color = "white";
    block.style.textAlign = "center";
    block.style.padding = "10px 0";
    block.style.whiteSpace = "pre";

    block.textContent = `${name}\n${start}–${end}`;
    chart.appendChild(block);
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

}