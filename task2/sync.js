"use strict";

const commands = ["LOAD", "ADD", "STORE"];
const trace = []; // 每一步只記當時選了哪個執行緒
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
    card.button.disabled = done;
    card.button.querySelector("span").textContent = done
        ? `T${card.id} 已完成`
        : `執行 T${card.id} 的 ${commands[pc]}`;
}

function showHistory(events) {
    const list = byId("history");
    list.replaceChildren();
    for (let i = 0; i < 6; i++) {
        const cell = document.createElement("li");
        const event = events[i];
        if (event) {
            cell.className = "t" + event.id;
            cell.textContent = `T${event.id} ${event.op}`;
            cell.title = `第 ${i + 1} 步，counter ${event.before} → ${event.after}`;
        } else {
            cell.textContent = String(i + 1).padStart(2, "0");
            cell.setAttribute("aria-label", `第 ${i + 1} 步尚未執行`);
        }
        list.append(cell);
    }
}

function render() {
    const { counter, threads, events } = simulate(trace);
    const complete = events.length === 6;
    const lost = complete && counter !== 2;
    byId("counter").textContent = counter;
    byId("count").textContent = events.length + " / 6";
    byId("progress").value = events.length;
    byId("undo").disabled = !events.length;
    cards.forEach((card, i) => showThread(card, threads[i]));
    showHistory(events);

    const status = byId("outcome");
    status.classList.toggle("lost", lost);
    byId("counter").classList.toggle("lost", lost);
    let explanation;
    if (complete) {
        status.textContent = lost ? "遺失更新 · Lost Update" : "符合預期";
        explanation = lost
            ? "兩個執行緒都讀到 0，後一次 STORE 又寫回 1，因此有一次加法沒有反映在共享值上。"
            : "後執行的執行緒讀到前一個寫回的 1，再加 1 得到 2。這次成功，換個順序仍可能遺失更新。";
    } else if (events.length) {
        const last = events[events.length - 1];
        status.textContent = "執行中";
        explanation = `T${last.id} · ${last.op}　${last.message}`;
    } else {
        status.textContent = "等待操作";
        explanation = "兩個執行緒各加 1。選擇 T1 或 T2 執行一步，試試交替執行與先後執行的差別。";
    }
    byId("explanation").textContent = explanation;
}

for (const card of cards) {
    card.button.addEventListener("click", () => {
        if (card.button.disabled) return;
        trace.push(card.id);
        render();
    });
}
byId("undo").onclick = () => {
    trace.pop();
    render();
};
byId("reset").onclick = () => {
    trace.length = 0;
    render();
};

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
