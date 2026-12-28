"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
var usages_exports = {};
__export(usages_exports, {
  stateUsages: () => stateUsages,
  windowNames: () => windowNames
});
module.exports = __toCommonJS(usages_exports);
var import_settings = require("./settings");
const WORDS = {
  en: ["Blinds", "Sensors", "move", "current position"],
  de: ["Rolll\xE4den", "Sensoren", "fahren", "aktuelle Position"],
  ru: ["\u0420\u043E\u043B\u044C\u0441\u0442\u0430\u0432\u043D\u0438", "\u0414\u0430\u0442\u0447\u0438\u043A\u0438", "\u0443\u043F\u0440\u0430\u0432\u043B\u0435\u043D\u0438\u0435", "\u0442\u0435\u043A\u0443\u0449\u0435\u0435 \u043F\u043E\u043B\u043E\u0436\u0435\u043D\u0438\u0435"],
  pt: ["Estores", "Sensores", "mover", "posi\xE7\xE3o atual"],
  nl: ["Rolluiken", "Sensoren", "bewegen", "huidige positie"],
  fr: ["Volets", "Capteurs", "d\xE9placer", "position actuelle"],
  it: ["Tapparelle", "Sensori", "muovere", "posizione attuale"],
  es: ["Persianas", "Sensores", "mover", "posici\xF3n actual"],
  pl: ["Rolety", "Czujniki", "sterowanie", "bie\u017C\u0105ca pozycja"],
  uk: ["\u0420\u043E\u043B\u0435\u0442\u0438", "\u0414\u0430\u0442\u0447\u0438\u043A\u0438", "\u043A\u0435\u0440\u0443\u0432\u0430\u043D\u043D\u044F", "\u043F\u043E\u0442\u043E\u0447\u043D\u0435 \u043F\u043E\u043B\u043E\u0436\u0435\u043D\u043D\u044F"],
  "zh-cn": ["\u5377\u5E18", "\u4F20\u611F\u5668", "\u79FB\u52A8", "\u5F53\u524D\u4F4D\u7F6E"]
};
function stateUsages(instance, native, request = {}, names = /* @__PURE__ */ new Map()) {
  const settings = (0, import_settings.readSettings)(native);
  const [blinds, sensors, move, position] = WORDS[request.lang ?? "en"] ?? WORDS.en;
  const wanted = Array.isArray(request.ids) ? new Set(request.ids) : void 0;
  const objectId = `system.adapter.${instance}`;
  const link = `#tab-instances/config/${objectId}`;
  const usages = [];
  const add = (id, access, where, active) => {
    if (!wanted || wanted.has(id)) {
      usages.push({ id, access, where, objectId, link, active });
    }
  };
  for (const [key, w] of Object.entries(settings.windows)) {
    const name = names.get(key) || key;
    const active = w.enabled && !!w.setId;
    const separate = !!w.actualId && w.actualId !== w.setId;
    if (w.setId) {
      add(w.setId, separate ? ["write"] : ["read", "write"], [blinds, name, move], active);
    }
    if (separate) {
      add(w.actualId, ["read"], [blinds, name, position], active);
    }
  }
  for (const sensor of settings.sensors) {
    add(sensor.id, ["read"], [sensors, sensor.name || sensor.id], sensor.enabled);
  }
  return { version: 1, usages };
}
function windowNames(windows) {
  return new Map(windows.map((w) => [w.key, [w.roomName, w.name].filter(Boolean).join(": ")]));
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  stateUsages,
  windowNames
});
//# sourceMappingURL=usages.js.map
