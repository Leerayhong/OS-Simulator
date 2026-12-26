"use strict";

const commands = ["LOAD", "ADD", "STORE"];
const presets = {
    alternate: [1, 2, 1, 2, 1, 2],
    serial: [1, 1, 1, 2, 2, 2]
};
let preset = "alternate";
let activeMode = "unlocked";
let leftPlan = []; // 並排時左邊無鎖，右邊沿用 plan 的 Mutex 事件。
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
    const useMutex = activeMode === "mutex";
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
    byId("lockInfo").hidden = activeMode !== "mutex";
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
function addSlot(historyList, index) {
    const cell = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.innerHTML = '<span class="number"></span><span class="op"></span><span class="value"></span>';
    button.querySelector(".number").textContent = String(index + 1).padStart(2, "0");
    button.onclick = () => seek(index + 1);
    cell.append(button);
    historyList.append(cell);
}

function showTimeline(historyList, events, locked) {
    // 未執行的指令僅預覽順序，不提前顯示計算結果。
    while (historyList.childElementCount < events.length) addSlot(historyList, historyList.childElementCount);
    while (historyList.childElementCount > events.length) historyList.lastElementChild.remove();
    historyList.style.setProperty("--columns", events.length);
    events.forEach((event, i) => {
        const slot = historyList.children[i].firstElementChild;
        const seen = i < visited;
        const current = i + 1 === Math.min(cursor, events.length);
        const overwritten = event.op === "STORE" && event.before === event.counter;
        slot.className = "t" + event.id;
        slot.querySelector(".op").dataset.thread = "T" + event.id;
        slot.classList.toggle("ahead", i >= cursor);
        slot.classList.toggle("overwritten", seen && overwritten);
        slot.classList.toggle("wait-event", event.op === "WAIT");
        slot.disabled = !seen;
        if (current) slot.setAttribute("aria-current", "step");
        else slot.removeAttribute("aria-current");
        slot.querySelector(".op").textContent = event.op;
        slot.querySelector(".value").textContent = seen ? event.counter : "—";
        const value = seen ? `共享值 ${event.before} → ${event.counter}` : "尚未執行";
        const detail = seen && locked ? "，" + event.message : "";
        const label = `事件 ${i + 1}，T${event.id} ${event.op}，${value}${detail}`;
        slot.setAttribute("aria-label", label);
        slot.title = seen ? label + "，點選回看" : label;
    });
}

// 每邊恰好三次請求，保留原有的兩個具名範例。
function addOrders() {
    const group = document.createElement("optgroup");
    group.label = "其他順序（1 代表 T1，2 代表 T2）";
    function build(order, ones, twos) {
        if (ones > 0) build(order + "1", ones - 1, twos);
        if (twos > 0) build(order + "2", ones, twos - 1);
        if (ones || twos || order === "121212" || order === "111222") return;
        presets[order] = Array.from(order, Number);
        group.append(new Option(order, order));
    }
    build("", 3, 3);
    scenario.append(group);
}

function showRequests(order) {
    const list = byId("requests");
    list.replaceChildren();
    for (const id of order) {
        const chip = document.createElement("li");
        chip.className = "t" + id;
        chip.textContent = "T" + id;
        list.append(chip);
    }
}

function showRun(side, events) {
    // 一邊先完成時，保留最後的狀態，另一邊繼續前進。
    const pos = Math.min(cursor, events.length);
    const state = pos ? events[pos - 1] : initial;
    const done = pos === events.length;
    const lost = done && state.counter !== 2;
    const waiting = state.op === "WAIT";
    const get = key => byId(side + key);

    get("Counter").textContent = state.counter;
    get("Count").textContent = state.completed + " / 6";
    get("Reg1").textContent = state.threads[0].register ?? "—";
    get("Reg2").textContent = state.threads[1].register ?? "—";
    get("Run").classList.toggle("lost", lost);
    get("Run").classList.toggle("waiting", waiting);
    get("Run").classList.toggle("success", done && !lost);
    get("Status").textContent = done ? (lost ? "遺失更新" : "符合預期")
        : pos ? `T${state.id} · ${state.op}` : "等待操作";

    if (side === "right") {
        get("Owner").textContent = state.owner ? "T" + state.owner : "無";
        get("Waiting").textContent = state.waiting ? "T" + state.waiting : "無";
    } else {
        for (const id of [1, 2]) {
            const load = events.slice(0, pos).find(e => e.id === id && e.op === "LOAD");
            byId("read" + id).textContent = load?.before ?? "—";
        }
    }
    showTimeline(get("History"), events, side === "right");

    let note = side === "left" ? "兩個執行緒可同時讀取共享值。" : "先取得鎖，完成 STORE 才釋放。";
    if (pos) note = `T${state.id} · ${state.op}　${state.message}`;
    if (lost) note = `T${state.id} 最後又寫入 1，覆蓋前一次更新。`;
    else if (done) note = `T${state.id} 讀到 1，再加 1 寫回 2。`;
    get("Note").textContent = note;
    return state;
}

function renderComparison(mode) {
    const left = showRun("left", leftPlan);
    const right = showRun("right", plan);
    const end = cursor === plan.length;
    const split = plan.findIndex(e => e.op === "WAIT") + 1;
    const status = byId("outcome");
    const jump = byId("jump");

    byId("compareStep").textContent = cursor + " / " + plan.length;
    byId("compareProgress").max = plan.length;
    byId("compareProgress").value = cursor;
    byId("next").disabled = end || timer !== null;
    jump.hidden = !split || visited < split;
    jump.disabled = cursor === split && timer === null;
    jump.onclick = () => seek(split);
    status.classList.toggle("lost", end && left.counter !== right.counter);

    let text;
    if (end) {
        const different = left.counter !== right.counter;
        status.textContent = different ? "相差 1" : "結果相同";
        text = different
            ? `無鎖時 T1 和 T2 都讀到 0。Mutex 讓 T${plan[split - 1].id} 等到解鎖才讀到 1，保留了兩次更新。`
            : "第一個執行緒寫回後，另一個才開始讀取。這個順序沒有競爭，兩邊都得到 2。";
    } else if (cursor === 0) {
        status.textContent = "等待操作";
        text = "兩邊從 0 開始，各加兩次。按「下一步」或「自動播放」，比較同一組請求在兩種模式下的執行結果。";
    } else {
        status.textContent = timer !== null ? "播放中" : mode;
        if (cursor === split) {
            text = `事件 ${cursor} 首次分歧。無鎖的 T${right.id} 讀到 0，Mutex 的 T${right.id} 正在等鎖，還沒讀值。`;
        } else if (cursor === leftPlan.length) {
            text = "無鎖已完成。Mutex 多了一個 WAIT 事件，還剩最後一次 STORE。";
        } else if (split && cursor > split) {
            text = "WAIT 不算指令。兩邊各前進一個事件，已完成的指令數會相差一條。";
        } else {
            text = `事件 ${cursor} 兩邊都執行 T${right.id} 的 ${right.op}，目前共享值相同。`;
        }
    }
    byId("explanation").textContent = text;
}

function render(mode = "手動操作") {
    const playing = timer !== null;
    const complete = cursor === plan.length;
    byId("undo").disabled = cursor === 0;
    play.dataset.icon = playing ? "pause" : complete ? "replay" : "start";
    play.querySelector("span").textContent = playing ? "暫停"
        : complete ? "重新播放" : cursor ? "繼續播放" : "自動播放";
    if (activeMode === "compare") {
        scenario.value = preset;
        renderComparison(mode);
        return;
    }
    const useMutex = activeMode === "mutex";
    const state = cursor === 0 ? initial : plan[cursor - 1];
    const { counter, threads, completed } = state;
    const lost = complete && counter !== 2;
    byId("counter").textContent = counter;
    byId("count").textContent = completed + " / " + byId("progress").max;
    byId("progress").value = completed;
    showLock(state);
    cards.forEach(card => showThread(card, state));
    showTimeline(byId("history"), plan, useMutex);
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
            plan = simulate(presets[preset], activeMode === "mutex", choices);
            visited = cursor;
        }
        cursor++;
        visited = Math.max(visited, cursor);
        render();
    };
}

function reset() {
    const order = presets[preset];
    const comparing = activeMode === "compare";
    defaultPlan = simulate(order, activeMode !== "unlocked");
    plan = defaultPlan;
    leftPlan = comparing ? simulate(order, false) : [];
    if (comparing) {
        showRequests(order);
        byId("comparison").style.setProperty("--rows", plan.length);
    }
    seek(0);
}

function setMode(name) {
    if (activeMode === name) return;
    activeMode = name;
    const comparing = name === "compare";
    for (const button of document.querySelectorAll(".mode button")) {
        button.setAttribute("aria-pressed", String(button.id === name));
    }
    document.querySelector(".lab").classList.toggle("comparing", comparing);
    byId("lockInfo").hidden = name !== "mutex";
    byId("comparison").hidden = !comparing;
    byId("requestInfo").hidden = !comparing;
    byId("next").hidden = !comparing;
    byId("jump").hidden = true;
    reset();
}

for (const button of document.querySelectorAll(".mode button")) {
    button.onclick = () => setMode(button.id);
}
byId("next").onclick = () => {
    if (timer !== null || cursor >= plan.length) return;
    cursor++;
    visited = Math.max(visited, cursor);
    render("單步執行");
};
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

addOrders();
reset();
