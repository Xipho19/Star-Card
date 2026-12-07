/**
 * Lamps 平台适配层：把游戏原有的云存档调用接到 Lamps 游戏进度能力上。
 * 只有运行在 Lamps 宿主（UA 含 LampsSDK）时才启用；浏览器本地打开时保持原行为。
 */
(function (global) {
  "use strict";

  var ua = String((global.navigator && global.navigator.userAgent) || "");
  var inLamps = ua.indexOf("LampsSDK") !== -1;
  global.LampsHost = { active: inLamps };

  if (!inLamps) return;

  var queue = Promise.resolve();
  var cache = null;

  function platform() {
    return global.LampsPlatform;
  }

  function readPayload() {
    if (cache) return Promise.resolve(cache);
    var p = platform();
    if (!p || typeof p.getGameProgress !== "function") {
      return Promise.reject(new Error("云存档不可用"));
    }
    return p.getGameProgress().then(function (res) {
      if (!res || res.ok !== true) {
        throw new Error((res && res.message) || "云存档不可用");
      }
      var rec = res.data && res.data.record;
      var payload = rec && rec.gamePayload;
      cache = payload && typeof payload === "object" ? payload : {};
      return cache;
    });
  }

  function enqueue(fn) {
    var next = queue.then(fn, fn);
    queue = next.then(function () {}, function () {});
    return next;
  }

  global.ColorboxAI = global.ColorboxAI || {};
  global.ColorboxAI.cloudSave = {
    getValue: function (opt) {
      var key = opt && opt.key;
      return enqueue(function () {
        return readPayload().then(function (payload) {
          if (payload && Object.prototype.hasOwnProperty.call(payload, key)) {
            return { code: 200, data: payload[key] };
          }
          return { code: 404, message: "暂无云存档" };
        });
      });
    },
    setValue: function (opt) {
      var key = opt && opt.key;
      var value = opt && opt.value;
      return enqueue(function () {
        return readPayload().then(function (payload) {
          payload[key] = value;
          var p = platform();
          return p.saveGameProgress({ game_payload: payload }).then(function (res) {
            if (!res || res.ok !== true) {
              throw new Error((res && res.message) || "云存档写入失败");
            }
            return { code: 200 };
          });
        });
      });
    }
  };
})(typeof window !== "undefined" ? window : globalThis);