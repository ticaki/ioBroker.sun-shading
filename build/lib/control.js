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
var control_exports = {};
__export(control_exports, {
  IDLE: () => IDLE,
  readMemory: () => readMemory,
  sensorAgrees: () => sensorAgrees,
  shutterStep: () => shutterStep
});
module.exports = __toCommonJS(control_exports);
const IDLE = { phase: "idle", since: 0 };
function moreOpen(position, rules) {
  return Math.abs(position - rules.open) < Math.abs(rules.shade - rules.open) - rules.tolerance;
}
function movedAway(memory, rules, input) {
  var _a;
  return !memory.passive && input.position !== void 0 && input.now - ((_a = memory.moved) != null ? _a : 0) > rules.settle && Math.abs(input.position - rules.shade) > rules.tolerance;
}
function shutterStep(memory, rules, input) {
  var _a;
  const { now, need, position } = input;
  switch (memory.phase) {
    case "idle":
      if (!need) {
        return { memory };
      }
      return shutterStep({ phase: "waitOn", since: now }, rules, input);
    case "waitOn":
      if (!need) {
        return { memory: { phase: "idle", since: now } };
      }
      if (now - memory.since < rules.delayOn) {
        return { memory };
      }
      if (position !== void 0 && !moreOpen(position, rules)) {
        return { memory: { phase: "shading", since: now, passive: true } };
      }
      return { memory: { phase: "shading", since: now, restore: position, moved: now }, set: rules.shade };
    case "shading":
      if (movedAway(memory, rules, input)) {
        return { memory: { phase: "held", since: now } };
      }
      if (!need) {
        return shutterStep({ ...memory, phase: "waitOff", since: now }, rules, input);
      }
      return { memory };
    case "waitOff":
      if (movedAway(memory, rules, input)) {
        return { memory: { phase: "idle", since: now } };
      }
      if (need) {
        return { memory: { ...memory, phase: "shading", since: now } };
      }
      if (now - memory.since < rules.delayOff) {
        return { memory };
      }
      if (memory.passive || rules.endAction === "none") {
        return { memory: { phase: "idle", since: now } };
      }
      return {
        memory: { phase: "idle", since: now },
        set: rules.endAction === "open" ? rules.open : (_a = memory.restore) != null ? _a : rules.open
      };
    case "held":
      if (need) {
        return { memory: memory.clear === void 0 ? memory : { phase: "held", since: memory.since } };
      }
      if (memory.clear === void 0) {
        return shutterStep({ ...memory, clear: now }, rules, input);
      }
      return now - memory.clear >= rules.delayOff ? { memory: { phase: "idle", since: now } } : { memory };
  }
}
function readMemory(v) {
  var _a;
  if (typeof v !== "object" || v === null) {
    return IDLE;
  }
  const m = v;
  const phase = ["idle", "waitOn", "shading", "waitOff", "held"].find((p) => p === m.phase);
  const n = (x) => typeof x === "number" && Number.isFinite(x) ? x : void 0;
  if (!phase) {
    return IDLE;
  }
  return {
    phase,
    since: (_a = n(m.since)) != null ? _a : 0,
    restore: n(m.restore),
    moved: n(m.moved),
    passive: m.passive === true ? true : void 0,
    clear: n(m.clear)
  };
}
function sensorAgrees(before, value, on, off) {
  if (value === void 0) {
    return before;
  }
  if (on <= off) {
    return value <= on ? true : value > off ? false : before;
  }
  return value >= on ? true : value < off ? false : before;
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  IDLE,
  readMemory,
  sensorAgrees,
  shutterStep
});
//# sourceMappingURL=control.js.map
