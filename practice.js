"use strict";

// 三題都對應到模擬器裡可以重現的輸入，答錯後可以再試。
(() => {
    const problems = [
        {
            question: "RR 的第一個時間片結束時，誰排在佇列最前面？",
            given: "P1、P2、P3 依序在 0、1、2 抵達，執行時間為 5、3、1。時間片為 2。",
            answers: ["P1", "P2", "P3"],
            key: 1,
            hints: ["P1 的時間片用完了。先把這段時間抵達的行程排進佇列。", "", "P3 剛抵達，還有一個行程從時刻 1 就在等。"],
            why: "P2 在時刻 1 抵達，P3 在時刻 2 入隊，P1 才排回隊尾。所以派送前的順序是 P2 → P3 → P1。",
            verify: "看時刻 2 的佇列"
        },
        {
            question: "兩個執行緒都讀到 0。無鎖時，最後的共享值是多少？",
            given: "T1、T2 交替執行，各自依序 LOAD、ADD 1、STORE。",
            answers: ["0", "1", "2"],
            key: 1,
            hints: ["兩邊都會把暫存器內的數值加 1，再寫回共享變數。", "", "第二個執行緒在第一次 STORE 之前就已經讀了舊值。"],
            why: "兩邊各自把 0 加成 1。第二次 STORE 又寫回 1，蓋掉第一次更新。從事件 2 繼續執行，就能看到差異。",
            verify: "看第 2 步的分歧"
        },
        {
            question: "FIFO 從 3 格增加到 4 格，缺頁次數會怎麼變？",
            given: "頁面序列　1 2 3 4 1 2 5 1 2 3 4 5",
            answers: ["增加", "不變", "減少"],
            key: 0,
            hints: ["", "比較第 5、6、8、9、12 步，兩組的命中結果有五次不同。", "FIFO 命中時不會更新載入順序。多一格仍可能比原來更早淘汰某頁。"],
            why: "3 格缺頁 9 次，4 格缺頁 10 次。第 5、6 步多兩次命中，第 8、9、12 步卻少了三次，這就是 Belady 異常。",
            verify: "看 1～8 格趨勢"
        }
    ];
    const get = id => document.getElementById(id);
    const topics = [...document.querySelectorAll("[data-topic]")];
    const prefix = "oslab-practice-v2";
    const all = (1 << problems.length) - 1;
    let current = 0;
    let passed = 0;
    let round = "initial";
    let localOnly = false;
    const solved = index => Boolean(passed & (1 << index));
    const answerKey = (id, index) => prefix + ":" + id + ":" + index;

    function useMemory() {
        localOnly = true;
        get("storage-note").hidden = false;
    }
    function legacy() {
        try { return JSON.parse(localStorage.getItem("oslab-practice-v1")); }
        catch { return null; }
    }
    // 各題分開記錄，避免不同分頁同時答對時互相蓋掉。切題不寫分數。
    function readProgress() {
        if (localOnly) return;
        try {
            const id = localStorage.getItem(prefix) || "initial";
            const old = id === "initial" ? legacy()?.passed : 0;
            let mask = Number.isInteger(old) && old >= 0 && old <= all ? old : 0;
            problems.forEach((_, i) => {
                if (localStorage.getItem(answerKey(id, i)) === "1") mask |= 1 << i;
            });
            round = id;
            passed = mask;
        } catch { useMemory(); }
    }
    function record() {
        passed |= 1 << current;
        if (localOnly) return;
        try { localStorage.setItem(answerKey(round, current), "1"); }
        catch { useMemory(); }
    }
    function restart() {
        const previous = round;
        // 先切換輪次，舊分頁遲到的寫入不計入新一輪。
        round = Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
        passed = 0;
        if (localOnly) return;
        try {
            localStorage.setItem(prefix, round);
            problems.forEach((_, i) => localStorage.removeItem(answerKey(previous, i)));
        } catch { useMemory(); }
    }
    // 每個分頁記住自己正在看的題目，從模擬器返回時不受其他分頁影響。
    function lastTopic() {
        let index = round === "initial" ? legacy()?.current : 0;
        try {
            const saved = JSON.parse(sessionStorage.getItem(prefix));
            if (saved?.round === round) index = saved.current;
        } catch { /* 仍可使用第一題或舊版題號。 */ }
        return Number.isInteger(index) && problems[index] ? index : 0;
    }
    function rememberTopic() {
        try { sessionStorage.setItem(prefix, JSON.stringify({round, current})); }
        catch { /* 分頁內仍可切題。 */ }
    }
    function progress() {
        get("next-topic").textContent = passed === all ? "重新挑戰" : "下一題 →";
        const n = topics.filter((_, i) => solved(i)).length;
        get("score").textContent = n === 3 ? "3 / 3 全部答對" : "已答對 " + n + " / 3";
        topics.forEach((btn, i) => {
            btn.classList.toggle("solved", solved(i));
            btn.setAttribute("aria-label", btn.textContent + (solved(i) ? "，已答對" : "，未完成"));
            btn.setAttribute("aria-pressed", String(i === current));
        });
    }
    function showAnswer(index) {
        const item = problems[current];
        const correct = item.key === index;
        const answers = [...get("choices").children];
        for (const [i, btn] of answers.entries()) {
            btn.classList.toggle("miss", !correct && index === i);
            btn.classList.toggle("hit", correct && index === i);
            btn.setAttribute("aria-pressed", String(i === index));
            btn.setAttribute("aria-disabled", String(correct));
        }
        get("followup").hidden = false;
        get("feedback").classList.toggle("retry", !correct);
        get("feedback").textContent = correct ? "答對了！" + item.why : "再試一次。" + item.hints[index];
        get("next-topic").hidden = !correct;
        progress();
    }
    function select(index) {
        current = index;
        const item = problems[index];
        get("question").textContent = item.question;
        get("given").textContent = item.given;
        get("choices").replaceChildren();
        item.answers.forEach((value, i) => {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.textContent = value;
            btn.setAttribute("aria-pressed", "false");
            btn.onclick = () => {
                if (!refresh() || index !== current || solved(current)) return;
                if (i === item.key) record();
                showAnswer(i);
                get("followup").scrollIntoView({ block: "nearest" });
            };
            get("choices").append(btn);
        });
        get("followup").hidden = true;
        get("feedback").textContent = "";
        get("verify").href = "task" + (index + 1) + "/index.html#practice";
        get("verify").firstChild.nodeValue = item.verify + " ";
        if (solved(index)) showAnswer(item.key);
        else progress();
        rememberTopic();
    }
    function refresh() {
        const previous = round;
        const wasSolved = solved(current);
        readProgress();
        if (previous !== round) {
            select(0);
            return false;
        }
        if (wasSolved !== solved(current)) select(current);
        else progress();
        return true;
    }

    topics.forEach((btn, i) => { btn.onclick = () => { readProgress(); select(i); }; });
    get("next-topic").onclick = () => {
        const complete = passed === all;
        if (!refresh() || !solved(current)) return;
        if (complete && passed === all) {
            restart();
            select(0);
        } else if (passed !== all) {
            let next = (current + 1) % problems.length;
            while (solved(next)) next = (next + 1) % problems.length;
            select(next);
        }
        topics[current].focus({preventScroll: true});
        get("practice").scrollIntoView({block: "nearest"});
    };
    window.addEventListener("storage", event => {
        if (event.key === null || event.key.startsWith(prefix) || event.key === "oslab-practice-v1") refresh();
    });
    window.addEventListener("pageshow", refresh);
    document.addEventListener("visibilitychange", () => {
        if (!document.hidden) refresh();
    });
    readProgress();
    select(lastTopic());
    get("practice").hidden = false;
    if (location.hash === "#practice") get("practice").scrollIntoView({block: "nearest"});
})();
