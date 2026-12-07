/**
 * 背包按钮：拖动 + 左右边缘吸附收起
 * - 拖动到左右两侧，自动收成一条竖边条
 * - 点击边条仍然打开背包（沿用游戏原有逻辑）
 * - 位置和吸附状态保存在 localStorage
 */
(function () {
  "use strict";

  var KEY = "sh_bag_btn_v1";
  var btn = null;

  function vw() { return document.documentElement.clientWidth || window.innerWidth; }
  function vh() { return document.documentElement.clientHeight || window.innerHeight; }
  function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }

  function isCollapsed() {
    return btn.classList.contains("bag-collapsed");
  }

  function place(left, top) {
    var w = btn.offsetWidth || 52;
    var h = btn.offsetHeight || 57;
    left = clamp(left, 0, Math.max(0, vw() - w));
    top = clamp(top, 6, Math.max(6, vh() - h - 6));
    btn.style.left = left + "px";
    btn.style.top = top + "px";
    btn.style.right = "auto";
    btn.style.bottom = "auto";
  }

  function clearCollapsed() {
    btn.classList.remove("bag-collapsed", "bag-collapsed-left", "bag-collapsed-right");
  }

  function collapse(side, topHint) {
    var r = btn.getBoundingClientRect();
    var top = typeof topHint === "number" ? topHint : (r.top || parseFloat(btn.style.top) || 6);
    btn.classList.add("bag-collapsed");
    btn.classList.toggle("bag-collapsed-left", side === "left");
    btn.classList.toggle("bag-collapsed-right", side === "right");
    btn.style.top = Math.max(6, top) + "px";
    if (side === "left") {
      btn.style.left = "0px";
      btn.style.right = "auto";
    } else {
      btn.style.right = "0px";
      btn.style.left = "auto";
    }
    save();
  }

  function expand() {
    var r = btn.getBoundingClientRect();
    clearCollapsed();
    btn.style.right = "auto";
    place(r.left, r.top);
  }

  function save() {
    try {
      var r = btn.getBoundingClientRect();
      var side = btn.classList.contains("bag-collapsed-left")
        ? "left"
        : btn.classList.contains("bag-collapsed-right")
        ? "right"
        : null;
      localStorage.setItem(KEY, JSON.stringify({
        left: Math.round(r.left),
        top: Math.round(r.top),
        side: side
      }));
    } catch (e) {}
  }

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) {
        // 首次进入：默认吸附在左侧边，不再占用顶部空间
        var startTop = Math.max(96, Math.round(vh() * 0.28));
        btn.style.top = startTop + "px";
        collapse("left", startTop);
        return;
      }
      var p = JSON.parse(raw);
      if (!p || typeof p.left !== "number") return;
      btn.style.top = (p.top || 6) + "px";
      if (p.side === "left" || p.side === "right") {
        btn.style.left = (p.left || 0) + "px";
        collapse(p.side, p.top);
      } else {
        place(p.left, p.top);
      }
    } catch (e) {}
  }

  function init() {
    btn = document.getElementById("bagBtn");
    if (!btn) return;

    load();

    var dragging = false;
    var moved = false;
    var suppress = false;
    var startX = 0, startY = 0, offX = 0, offY = 0;

    btn.addEventListener("pointerdown", function (e) {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      var r = btn.getBoundingClientRect();
      startX = e.clientX;
      startY = e.clientY;
      offX = e.clientX - r.left;
      offY = e.clientY - r.top;
      dragging = false;
      moved = false;
      suppress = false;
      btn.classList.add("bag-dragging");
      try { btn.setPointerCapture(e.pointerId); } catch (_) {}
    });

    btn.addEventListener("pointermove", function (e) {
      if (!btn.classList.contains("bag-dragging")) return;
      var dx = e.clientX - startX;
      var dy = e.clientY - startY;
      if (!moved && Math.sqrt(dx * dx + dy * dy) < 6) return;
      if (!moved) {
        moved = true;
        dragging = true;
        if (isCollapsed()) expand();
      }
      e.preventDefault();
      place(e.clientX - offX, e.clientY - offY);
    });

    function finish() {
      if (!btn.classList.contains("bag-dragging")) return;
      btn.classList.remove("bag-dragging");
      if (!dragging) return;
      suppress = true;
      setTimeout(function () { suppress = false; }, 400);

      var r = btn.getBoundingClientRect();
      var cx = r.left + r.width / 2;
      if (cx < 56) collapse("left");
      else if (cx > vw() - 56) collapse("right");
      else { clearCollapsed(); save(); }
    }

    btn.addEventListener("pointerup", finish);
    btn.addEventListener("pointercancel", finish);

    // 拖动结束后拦截一次 click，避免误开背包
    btn.addEventListener("click", function (e) {
      if (!suppress) return;
      e.preventDefault();
      e.stopPropagation();
    }, true);

    window.addEventListener("resize", function () {
      if (isCollapsed()) {
        if (btn.classList.contains("bag-collapsed-left")) { btn.style.left = "0px"; btn.style.right = "auto"; }
        else { btn.style.right = "0px"; btn.style.left = "auto"; }
        return;
      }
      var r = btn.getBoundingClientRect();
      place(r.left, r.top);
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();