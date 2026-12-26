"use strict";

const commands = ["LOAD", "ADD", "STORE"];
const presets = {
    alternate: [1, 2, 1, 2, 1, 2],
    serial: [1, 1, 1, 2, 2, 2]
};
let preset = "alternate";
let plan = [...presets[preset]];
let cursor = 0;  // 畫面目前呈現到第幾步
let visited = 0; // 回看時保留已走過的步驟
let timer = null;
const byId = id => document.getElementById(id);
const cards = [1, 2].map(id => {
    const panel = byId("thread" + id);
    return {
        id,
        reg: byId("reg" + id),
        button: byId("step" + id),
        status: panel.querySelector(".status"),
        hint: panel.querySelector(".hint"),
        commands: panel.querySelectorAll("li")
    };
});

// 只從操作順序重建狀態，回上一步也會復原暫存值與共享值。
function simulate(sequence) {
    let counter = 0;
    const threads = [{ pc: 0, register: null }, { pc: 0, register: null }];
    const events = [];

    for (const id of sequence) {
        const thread = threads[id - 1];
        const op = commands[thread.pc];
        const before = counter;
        let message;

        if (op === "LOAD") {
            thread.register = counter;
            message = `讀取 counter 的值 ${counter}，存入 R${id}。`;
        } else if (op === "ADD") {
            thread.register += 1;
            message = `R${id} 加 1 後為 ${thread.register}，共享值仍是 ${counter}。`;
        } else {
            counter = thread.register;
            message = `將 R${id} 的值 ${counter} 寫回，counter 從 ${before} 變成 ${counter}。`;
        }
        thread.pc++;
        events.push({ id, op, message, before, after: counter });
    }
    return { counter, threads, events };
}

function showThread(card, thread) {
    const { pc, register } = thread;
    const done = pc === commands.length;
    card.reg.textContent = register === null ? "—" : register;
    card.status.textContent = ["就緒", "已讀取", "已加一", "已完成"][pc];
    card.commands.forEach((step, index) => {
        step.classList.toggle("done", index < pc);
        if (index === pc) step.setAttribute("aria-current", "step");
        else step.removeAttribute("aria-current");
    });

    const reg = "R" + card.id;
    card.hint.textContent = [
        `將共享值讀入 ${reg}`,
        `只將 ${reg} 加 1，不更動共享值`,
        `將 ${reg} 的值寫回 counter`,
        `已將 ${register} 寫回 counter`
    ][pc];
    card.button.disabled = done || timer !== null;
    card.button.querySelector("span").textContent = done
        ? `T${card.id} 已完成`
        : timer !== null ? "暫停後可手動操作" : `執行 T${card.id} 的 ${commands[pc]}`;
}

const play = byId("play");
const speed = byId("speed");
const scenario = byId("scenario");

// 固定六個按鈕，更新資料時保留鍵盤焦點。
const slots = plan.map((_, index) => {
    const cell = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.innerHTML = '<span class="number"></span><span class="op"></span><span class="value"></span>';
    button.querySelector(".number").textContent = String(index + 1).padStart(2, "0");
    button.onclick = () => seek(index + 1);
    cell.append(button);
    byId("history").append(cell);
    return button;
});

function showTimeline() {
    // 未執行的指令僅預覽順序，不提前顯示計算結果。
    simulate(plan).events.forEach((event, i) => {
        const slot = slots[i];
        const seen = i < visited;
        const current = i + 1 === cursor;
        const overwritten = event.op === "STORE" && event.before === event.after;
        slot.className = "t" + event.id;
        slot.classList.toggle("ahead", i >= cursor);
        slot.classList.toggle("overwritten", seen && overwritten);
        slot.disabled = !seen;
        if (current) slot.setAttribute("aria-current", "step");
        else slot.removeAttribute("aria-current");
        slot.querySelector(".op").textContent = event.op;
        slot.querySelector(".value").textContent = seen ? event.after : "—";
        const value = seen ? `共享值 ${event.before} → ${event.after}` : "尚未執行";
        const label = `第 ${i + 1} 步，T${event.id} ${event.op}，${value}`;
        slot.setAttribute("aria-label", label);
        slot.title = seen ? label + "，點選回看" : label;
    });
}

function render(mode = "手動操作") {
    const { counter, threads, events } = simulate(plan.slice(0, cursor));
    const complete = cursor === plan.length;
    const lost = complete && counter !== 2;
    const playing = timer !== null;
    byId("counter").textContent = counter;
    byId("count").textContent = cursor + " / " + plan.length;
    byId("progress").value = cursor;
    byId("undo").disabled = cursor === 0;
    cards.forEach((card, i) => showThread(card, threads[i]));
    showTimeline();

    play.dataset.icon = playing ? "pause" : complete ? "replay" : "start";
    play.querySelector("span").textContent = playing ? "暫停"
        : complete ? "重新播放" : cursor ? "繼續播放" : "自動播放";
    scenario.value = presets[preset].every((id, i) => plan[i] === id) ? preset : "custom";

    const status = byId("outcome");
    status.classList.toggle("lost", lost);
    byId("counter").classList.toggle("lost", lost);
    let explanation;
    if (complete) {
        status.textContent = lost ? "遺失更新 · Lost Update" : "符合預期";
        const first = events.findIndex(event => event.op === "STORE");
        const last = events[cursor - 1];
        explanation = lost
            ? `兩邊都讀到 0。第 ${first + 1} 步 T${events[first].id} 寫回 1，第 6 步 T${last.id} 又寫回 1，少了一次更新。`
            : `T${last.id} 讀到另一個執行緒寫回的 1，再加 1 得到 2。試試交替執行，比較結果。`;
    } else if (cursor) {
        const last = events[cursor - 1];
        status.textContent = playing ? "播放中" : mode;
        explanation = `第 ${cursor} 步 · T${last.id} ${last.op}　${last.message}`;
        if (last.op === "LOAD" && counter === 0 && threads.every(t => t.pc > 0)) {
            explanation += "兩邊都讀到 0，接下來的寫入可能互相覆蓋。";
        }
    } else {
        status.textContent = "等待操作";
        explanation = "按「自動播放」或在下方手動執行 T1、T2。點選已執行的步驟可回看當時的數值。";
    }
    byId("explanation").textContent = explanation;
}

function stop() {
    clearTimeout(timer);
    timer = null;
}

function seek(step, mode = "回看中") {
    stop();
    cursor = step;
    render(mode);
}

// 每次只排定下一個指令。變更速度時先取消舊計時，避免多走一步。
function schedule() {
    stop();
    if (cursor < plan.length) {
        timer = setTimeout(advance, 1000 / Number(speed.value));
    }
    render();
}

function advance() {
    cursor++;
    visited = Math.max(visited, cursor);
    schedule();
}

play.onclick = () => {
    if (timer !== null) {
        seek(cursor, "已暫停");
    } else if (cursor === 0 || cursor === plan.length) {
        cursor = 0;
        visited = 0;
        advance();
    } else {
        schedule();
    }
};
speed.onchange = () => {
    if (timer !== null) schedule();
};

for (const card of cards) {
    card.button.onclick = () => {
        if (card.button.disabled) return;
        if (plan[cursor] !== card.id) {
            // 把選定執行緒的下一個指令移到目前位置，每邊仍各有三步。
            const next = plan.indexOf(card.id, cursor);
            plan.splice(next, 1);
            plan.splice(cursor, 0, card.id);
            visited = cursor;
        }
        cursor++;
        visited = Math.max(visited, cursor);
        render();
    };
}

function reset() {
    plan = [...presets[preset]];
    visited = 0;
    seek(0);
}
scenario.onchange = () => {
    preset = scenario.value;
    reset();
};
byId("undo").onclick = () => seek(cursor - 1);
byId("reset").onclick = reset;

const theme = byId("theme");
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

render();
