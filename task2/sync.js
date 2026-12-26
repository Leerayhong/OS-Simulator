"use strict";

const commands = ["LOAD", "ADD", "STORE"];
const presets = {
    alternate: [1, 2, 1, 2, 1, 2],
    serial: [1, 1, 1, 2, 2, 2]
};
let preset = "alternate";
let useMutex = false;
let plan = [];   // 每個事件都保存執行後的狀態，可直接回看與重播
let defaultPlan = [];
let cursor = 0;  // 畫面目前呈現到第幾步
let visited = 0; // 回看時保留已走過的步驟
let timer = null;
const byId = id => document.getElementById(id);
const cards = [1, 2].map(id => {
    const panel = byId("thread" + id);
    return {
        id, panel,
        reg: byId("reg" + id),
        button: byId("step" + id),
        status: panel.querySelector(".status"),
        hint: panel.querySelector(".hint"),
        commands: panel.querySelectorAll("li")
    };
});

const initial = {
    counter: 0, owner: null, waiting: null, completed: 0,
    threads: [{ pc: 0, register: null }, { pc: 0, register: null }]
};

// order 是六條指令的排程偏好。手動操作時，先依 choices 重演已選過的事件。
function simulate(order, locked, choices = []) {
    const pending = [...order];
    const threads = initial.threads.map(thread => ({ ...thread }));
    const events = [];
    let { counter, owner, waiting, completed } = initial;

    while (pending.length) {
        // 等鎖的執行緒仍保留它的 LOAD，先讓持鎖者繼續執行。
        const id = choices[events.length] ?? pending.find(t => t !== waiting);
        const index = pending.indexOf(id);
        if (index < 0 || id === waiting) throw new Error("無法執行這個步驟");

        const thread = threads[id - 1];
        const before = counter;
        let op = commands[thread.pc];
        let message;
        if (locked && owner !== null && owner !== id) {
            waiting = id;
            op = "WAIT";
            message = `T${owner} 持有鎖。T${id} 尚未讀取共享值，等待不計入六條指令。`;
        } else {
            if (op === "LOAD") {
                if (locked) owner = id;
                thread.register = counter;
                message = (locked ? "取得鎖，" : "") + `將共享值 ${counter} 讀入 R${id}。`;
            } else if (op === "ADD") {
                thread.register += 1;
                message = `R${id} 加 1 後為 ${thread.register}，共享值仍是 ${counter}。`;
            } else {
                counter = thread.register;
                message = `寫回 ${counter}，共享值從 ${before} 變成 ${counter}。`;
                if (locked) {
                    message += waiting ? `釋放鎖，T${waiting} 現在可以取得鎖。` : "釋放鎖。";
                    owner = null;
                    waiting = null;
                }
            }
            pending.splice(index, 1);
            thread.pc++;
            completed++;
        }
        events.push({
            id, op, message, before, counter, owner, waiting, completed,
            threads: threads.map(t => ({ ...t }))
        });
    }
    return events;
}

function showThread(card, state) {
    const { id } = card;
    const { pc, register } = state.threads[id - 1];
    const done = pc === commands.length;
    const holds = state.owner === id;
    const waits = state.waiting === id;
    const busy = !done && state.owner !== null && !holds;

    card.panel.classList.toggle("holding", holds);
    card.panel.classList.toggle("blocked", waits);
    card.reg.textContent = register === null ? "—" : register;
    const label = ["就緒", "已讀取", "已加一", "已完成"][pc];
    card.status.textContent = waits ? "等待鎖" : holds ? "持鎖中 · " + label : label;
    card.commands.forEach((step, index) => {
        step.classList.toggle("done", index < pc);
        if (index === pc && !waits) step.setAttribute("aria-current", "step");
        else step.removeAttribute("aria-current");
    });

    card.hint.textContent = [
        (useMutex ? "取得鎖，再" : "") + `將共享值讀入 R${id}`,
        `只將 R${id} 加 1，不更動共享值`,
        `將 R${id} 寫回 counter` + (useMutex ? " 並釋放鎖" : ""),
        `已將 ${register} 寫回 counter` + (useMutex ? " 並釋放鎖" : "")
    ][pc];
    if (busy) {
        card.hint.textContent = waits
            ? `T${state.owner} 完成 STORE 後，T${id} 就能取得鎖`
            : `鎖由 T${state.owner} 持有，現在嘗試取得鎖會進入等待`;
    }
    card.button.disabled = done || waits || timer !== null;
    let action = `執行 T${id} 的 ${commands[pc]}`;
    if (done) action = `T${id} 已完成`;
    else if (waits) action = `T${id} 等待 T${state.owner} 解鎖`;
    else if (timer !== null) action = "暫停後可手動操作";
    else if (busy) action = `T${id} 嘗試取得鎖`;
    card.button.querySelector("span").textContent = action;
}

function showLock(state) {
    byId("mutex").setAttribute("aria-pressed", String(useMutex));
    byId("unlocked").setAttribute("aria-pressed", String(!useMutex));
    byId("lockInfo").hidden = !useMutex;
    for (const key of ["owner", "waiting"]) {
        const id = state[key];
        const tag = byId(key);
        tag.textContent = id ? "T" + id : "無";
        tag.className = id ? "t" + id : "";
    }
    byId("lockInfo").classList.toggle("in-use", state.owner !== null);
}

const play = byId("play");
const speed = byId("speed");
const scenario = byId("scenario");

// WAIT 會多出一格。僅在事件總數改變時增減按鈕，保留鍵盤焦點。
const historyList = byId("history");
function addSlot(index) {
    const cell = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.innerHTML = '<span class="number"></span><span class="op"></span><span class="value"></span>';
    button.querySelector(".number").textContent = String(index + 1).padStart(2, "0");
    button.onclick = () => seek(index + 1);
    cell.append(button);
    historyList.append(cell);
}

function showTimeline() {
    // 未執行的指令僅預覽順序，不提前顯示計算結果。
    while (historyList.childElementCount < plan.length) addSlot(historyList.childElementCount);
    while (historyList.childElementCount > plan.length) historyList.lastElementChild.remove();
    historyList.style.setProperty("--columns", plan.length);
    plan.forEach((event, i) => {
        const slot = historyList.children[i].firstElementChild;
        const seen = i < visited;
        const current = i + 1 === cursor;
        const overwritten = event.op === "STORE" && event.before === event.counter;
        slot.className = "t" + event.id;
        slot.classList.toggle("ahead", i >= cursor);
        slot.classList.toggle("overwritten", seen && overwritten);
        slot.classList.toggle("wait-event", event.op === "WAIT");
        slot.disabled = !seen;
        if (current) slot.setAttribute("aria-current", "step");
        else slot.removeAttribute("aria-current");
        slot.querySelector(".op").textContent = event.op;
        slot.querySelector(".value").textContent = seen ? event.counter : "—";
        const value = seen ? `共享值 ${event.before} → ${event.counter}` : "尚未執行";
        const detail = seen && useMutex ? "，" + event.message : "";
        const label = `事件 ${i + 1}，T${event.id} ${event.op}，${value}${detail}`;
        slot.setAttribute("aria-label", label);
        slot.title = seen ? label + "，點選回看" : label;
    });
}

function render(mode = "手動操作") {
    const state = cursor === 0 ? initial : plan[cursor - 1];
    const { counter, threads, completed } = state;
    const complete = completed === commands.length * cards.length;
    const lost = complete && counter !== 2;
    const playing = timer !== null;
    byId("counter").textContent = counter;
    byId("count").textContent = completed + " / " + byId("progress").max;
    byId("progress").value = completed;
    byId("undo").disabled = cursor === 0;
    showLock(state);
    cards.forEach(card => showThread(card, state));
    showTimeline();

    play.dataset.icon = playing ? "pause" : complete ? "replay" : "start";
    play.querySelector("span").textContent = playing ? "暫停"
        : complete ? "重新播放" : cursor ? "繼續播放" : "自動播放";
    const matches = plan.length === defaultPlan.length && plan.every((event, i) => event.id === defaultPlan[i].id);
    scenario.value = matches ? preset : "custom";

    const status = byId("outcome");
    status.classList.toggle("lost", lost);
    byId("counter").classList.toggle("lost", lost);
    let explanation;
    if (complete) {
        status.textContent = lost ? "遺失更新 · Lost Update" : "符合預期";
        const first = plan.findIndex(event => event.op === "STORE");
        const last = state;
        explanation = lost
            ? `兩邊都讀到 0。第 ${first + 1} 步 T${plan[first].id} 寫回 1，第 6 步 T${last.id} 又寫回 1，少了一次更新。`
            : `T${last.id} 讀到另一個執行緒寫回的 1，再加 1 得到 2。試試交替執行，比較結果。`;
        if (useMutex && !lost) {
            const blocked = plan.find(event => event.op === "WAIT");
            const prefix = blocked ? `T${blocked.id} 等到鎖釋放，才讀到 1` : `T${last.id} 取得鎖後讀到 1`;
            explanation = prefix + "，再加 1 寫回 2。兩次更新都保留下來了。";
        }
    } else if (cursor) {
        const last = state;
        status.textContent = playing ? "播放中" : mode;
        explanation = `事件 ${cursor} · T${last.id} ${last.op}　${last.message}`;
        if (last.op === "LOAD" && counter === 0 && threads.every(t => t.pc > 0)) {
            explanation += "兩邊都讀到 0，接下來的寫入可能互相覆蓋。";
        }
    } else {
        status.textContent = "等待操作";
        explanation = useMutex
            ? "先按 T1，再按 T2，觀察誰在等鎖。WAIT 只記錄等待，指令進度不變。"
            : "按「自動播放」或在下方手動執行 T1、T2。點選已發生的事件可回看當時的數值。";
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
    if (cursor === 0) visited = 0;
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
        if (plan[cursor].id !== card.id) {
            // 改變本次選擇時，舊的後續結果作廢，保留已發生的等待事件。
            const choices = plan.slice(0, cursor).map(event => event.id);
            choices.push(card.id);
            plan = simulate(presets[preset], useMutex, choices);
            visited = cursor;
        }
        cursor++;
        visited = Math.max(visited, cursor);
        render();
    };
}

function reset() {
    defaultPlan = simulate(presets[preset], useMutex);
    plan = defaultPlan;
    seek(0);
}
function setMode(locked) {
    if (useMutex === locked) return;
    useMutex = locked;
    reset();
}
byId("unlocked").onclick = () => setMode(false);
byId("mutex").onclick = () => setMode(true);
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

reset();
