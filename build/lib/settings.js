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
var settings_exports = {};
__export(settings_exports, {
  DEFAULT_SETTINGS: () => DEFAULT_SETTINGS,
  readMirror: () => readMirror,
  readObstacle: () => readObstacle,
  readSensorPlace: () => readSensorPlace,
  readSettings: () => readSettings,
  readZone: () => readZone,
  rhythm: () => rhythm,
  safeId: () => safeId
});
module.exports = __toCommonJS(settings_exports);
var import_own_plan = require("./own-plan");
const DEFAULT_SETTINGS = {
  source: { kind: "home3d", instance: "", project: "", plan: "" },
  ownPlan: import_own_plan.EMPTY_PLAN,
  zones: [],
  windows: {},
  shadePosition: 20,
  openPosition: 100,
  delayOn: 2,
  delayOff: 15,
  endAction: "restore",
  minElevation: 3,
  sensors: [],
  mirrors: [],
  ownMirrors: [],
  obstacles: [],
  interval: 60,
  grid: 5,
  doorsOpen: true,
  atticCeiling: true,
  solidRailing: false,
  roofThickness: 25
};
const SENSORS_AT_LATEST = 60;
function rhythm(interval) {
  const sunEvery = Math.max(1, Math.ceil(interval / SENSORS_AT_LATEST));
  return { step: interval / sunEvery, sunEvery };
}
const isRecord = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v, fallback = "") => typeof v === "string" ? v.slice(0, 300) : fallback;
function number(v, fallback, min = -1e6, max = 1e6) {
  const n = typeof v === "string" && v.trim() ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}
function keys(v) {
  return Array.isArray(v) ? v.filter((k) => typeof k === "string" && k).map((k) => String(k)) : [];
}
function readSensorPlace(v) {
  if (!isRecord(v)) {
    return void 0;
  }
  const x = number(v.x, NaN);
  const z = number(v.z, NaN);
  if (Number.isNaN(x) || Number.isNaN(z)) {
    return void 0;
  }
  return {
    floor: text(v.floor),
    x,
    z,
    height: number(v.height, 0, -100, 100),
    tilt: number(v.tilt, 0, 0, 90),
    direction: (number(v.direction, 180) % 360 + 360) % 360
  };
}
function safeId(v) {
  return v.replace(/[^A-Za-z0-9_-]+/g, "_").replace(/^_+|_+$/g, "") || "_";
}
function freeId(v, kind, used) {
  const stored = text(v.id) && safeId(text(v.id));
  let n = stored ? 2 : used.size + 1;
  let id = stored || `${kind}_${n}`;
  while (used.has(id.toLowerCase())) {
    id = `${stored || kind}_${n++}`;
  }
  used.add(id.toLowerCase());
  return id;
}
function readZone(v, used) {
  if (!isRecord(v)) {
    return null;
  }
  const w = number(v.w, 0, 0, 100);
  const d = number(v.d, 0, 0, 100);
  const bottom = number(v.bottom, 0, -50, 100);
  const top = number(v.top, 0, -50, 100);
  if ([w, d, Math.abs(top - bottom)].filter((x) => x > 0).length < 2) {
    return null;
  }
  const id = freeId(v, "zone", used);
  return {
    id,
    name: text(v.name) || id,
    floor: text(v.floor),
    x: number(v.x, 0),
    z: number(v.z, 0),
    w,
    d,
    rotation: number(v.rotation, 0, -360, 360),
    bottom: Math.min(bottom, top),
    top: Math.max(bottom, top),
    windows: keys(v.windows),
    minShare: number(v.minShare, 0, 0, 100),
    enabled: v.enabled !== false
  };
}
function readMirror(v, used) {
  if (!isRecord(v)) {
    return null;
  }
  const w = number(v.w, 0, 0, 50);
  const h = number(v.h, 0, 0, 50);
  if (!(w > 0) || !(h > 0)) {
    return null;
  }
  const id = freeId(v, "mirror", used);
  return {
    id,
    name: text(v.name) || id,
    floor: text(v.floor),
    x: number(v.x, 0),
    z: number(v.z, 0),
    w,
    h,
    bottom: number(v.bottom, 0, -50, 100),
    rotation: number(v.rotation, 0, -360, 360),
    tilt: number(v.tilt, 0, -90, 90),
    enabled: v.enabled !== false
  };
}
const OBSTACLE_MIN = 0.01;
function readObstacle(v, used) {
  if (!isRecord(v)) {
    return null;
  }
  const w = number(v.w, 0, 0, 100);
  const d = number(v.d, 0, 0, 100);
  const bottom = number(v.bottom, 0, -50, 100);
  const top = number(v.top, 0, -50, 100);
  if (w < OBSTACLE_MIN || d < OBSTACLE_MIN || Math.abs(top - bottom) < OBSTACLE_MIN) {
    return null;
  }
  const id = freeId(v, "obstacle", used);
  return {
    id,
    name: text(v.name) || id,
    floor: text(v.floor),
    x: number(v.x, 0),
    z: number(v.z, 0),
    w,
    d,
    rotation: number(v.rotation, 0, -360, 360),
    bottom: Math.min(bottom, top),
    top: Math.max(bottom, top),
    enabled: v.enabled !== false
  };
}
function readSettings(native) {
  const n = isRecord(native) ? native : {};
  const d = DEFAULT_SETTINGS;
  const source = isRecord(n.source) ? n.source : {};
  const used = /* @__PURE__ */ new Set();
  const usedMirrors = /* @__PURE__ */ new Set();
  const usedObstacles = /* @__PURE__ */ new Set();
  const windows = {};
  for (const [key, v] of Object.entries(isRecord(n.windows) ? n.windows : {})) {
    if (isRecord(v)) {
      windows[key] = {
        setId: text(v.setId).trim(),
        actualId: text(v.actualId).trim(),
        shade: v.shade === null || v.shade === void 0 || v.shade === "" ? null : number(v.shade, 0),
        enabled: v.enabled !== false
      };
    }
  }
  const end = n.endAction === "open" || n.endAction === "none" ? n.endAction : "restore";
  return {
    source: {
      kind: source.kind === "own" ? "own" : "home3d",
      instance: text(source.instance),
      project: text(source.project),
      plan: text(source.plan)
    },
    ownPlan: (0, import_own_plan.readOwnPlan)(n.ownPlan),
    zones: (Array.isArray(n.zones) ? n.zones : []).map((z) => readZone(z, used)).filter((z) => z !== null),
    windows,
    shadePosition: number(n.shadePosition, d.shadePosition),
    openPosition: number(n.openPosition, d.openPosition),
    delayOn: number(n.delayOn, d.delayOn, 0, 1440),
    delayOff: number(n.delayOff, d.delayOff, 0, 1440),
    endAction: end,
    minElevation: number(n.minElevation, d.minElevation, 0, 90),
    sensors: (Array.isArray(n.sensors) ? n.sensors : []).filter(isRecord).map((s) => {
      const place = readSensorPlace(s.place);
      return {
        id: text(s.id).trim(),
        name: text(s.name),
        on: number(s.on, 0),
        off: number(s.off, number(s.on, 0)),
        windows: keys(s.windows),
        enabled: s.enabled !== false,
        ...place && { place },
        ...!place && s.covered === true && { covered: true }
      };
    }).filter((s) => s.id),
    mirrors: keys(n.mirrors),
    ownMirrors: (Array.isArray(n.ownMirrors) ? n.ownMirrors : []).map((m) => readMirror(m, usedMirrors)).filter((m) => m !== null),
    obstacles: (Array.isArray(n.obstacles) ? n.obstacles : []).map((o) => readObstacle(o, usedObstacles)).filter((o) => o !== null),
    interval: number(n.interval, d.interval, 10, 3600),
    grid: number(n.grid, d.grid, 1, 100),
    doorsOpen: n.doorsOpen !== false,
    atticCeiling: n.atticCeiling !== false,
    solidRailing: n.solidRailing === true,
    roofThickness: number(n.roofThickness, d.roofThickness, 0, 200)
  };
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  DEFAULT_SETTINGS,
  readMirror,
  readObstacle,
  readSensorPlace,
  readSettings,
  readZone,
  rhythm,
  safeId
});
//# sourceMappingURL=settings.js.map
