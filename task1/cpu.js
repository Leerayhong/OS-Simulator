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
    runSchedule(jobs, algorithm);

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