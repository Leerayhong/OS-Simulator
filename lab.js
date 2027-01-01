"use strict";

// 共用四頁的配色。用瀏覽器上一頁回到快取時也同步更新。
(() => {
    const root = document.documentElement;
    const theme = document.getElementById("theme");
    const key = "oslab-theme";
    function display(mode) {
        root.dataset.theme = mode;
        const label = mode === "dark" ? "淺色模式" : "深色模式";
        theme.querySelector("span").textContent = label;
        theme.setAttribute("aria-label", "切換" + label);
    }
    let localOnly = false;
    function restore() {
        if (localOnly) return;
        try {
            const saved = localStorage.getItem(key);
            display(saved === "light" ? "light" : "dark");
        } catch { /* 本機儲存停用時沿用目前配色。 */ }
    }
    restore();
    window.addEventListener("pageshow", restore);
    window.addEventListener("storage", event => { if (event.key === key || event.key === null) restore(); });
    theme.onclick = () => {
        const mode = root.dataset.theme === "dark" ? "light" : "dark";
        display(mode);
        try { localStorage.setItem(key, mode); } catch { localOnly = true; }
    };

    const back = document.querySelector("a.desktop");
    if (back && location.hash === "#practice") {
        back.href = "../index.html#practice";
        back.lastChild.textContent = "返回挑戰";
    }
})();
