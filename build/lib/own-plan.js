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
var own_plan_exports = {};
__export(own_plan_exports, {
  EMPTY_PLAN: () => EMPTY_PLAN,
  OWN_FLOOR: () => OWN_FLOOR,
  buildOwnScene: () => buildOwnScene,
  ownBuilding: () => ownBuilding,
  readOwnPlan: () => readOwnPlan
});
module.exports = __toCommonJS(own_plan_exports);
var import_scene = require("./scene");
const OWN_FLOOR = "own";
const EMPTY_PLAN = { north: 0, height: 2.5, walls: [], windows: [], slabs: [] };
const isRecord = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v) => typeof v === "string" ? v.slice(0, 200) : "";
function number(v, fallback, min = -1e3, max = 1e3) {
  const n = typeof v === "string" && v.trim() ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}
function point(v) {
  if (!Array.isArray(v) || v.length < 2) {
    return null;
  }
  const p = [number(v[0], NaN), number(v[1], NaN)];
  return Number.isFinite(p[0]) && Number.isFinite(p[1]) ? p : null;
}
function unique(wanted, prefix, used) {
  let id = wanted || `${prefix}1`;
  for (let i = 2; used.has(id); i++) {
    id = `${wanted || prefix}${i}`;
  }
  used.add(id);
  return id;
}
function readOwnPlan(v) {
  const p = isRecord(v) ? v : {};
  const used = /* @__PURE__ */ new Set();
  const walls = [];
  for (const w of Array.isArray(p.walls) ? p.walls.filter(isRecord) : []) {
    const a = point(w.a);
    const b = point(w.b);
    if (!a || !b || Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.05) {
      continue;
    }
    const height = w.height === null || w.height === void 0 || w.height === "" ? null : number(w.height, 0, 0, 100);
    walls.push({
      id: unique(text(w.id), "wall", used),
      a,
      b,
      thickness: number(w.thickness, 0.2, 0.01, 5),
      height
    });
  }
  const windows = [];
  for (const w of Array.isArray(p.windows) ? p.windows.filter(isRecord) : []) {
    const width = number(w.width, 0, 0, 100);
    const height = number(w.height, 0, 0, 100);
    if (!(width > 0) || !(height > 0) || !walls.some((x) => x.id === text(w.wall))) {
      continue;
    }
    const id = unique(text(w.id), "window", used);
    windows.push({
      id,
      name: text(w.name) || id,
      wall: text(w.wall),
      offset: number(w.offset, 0),
      width,
      sill: number(w.sill, 0, 0, 100),
      height
    });
  }
  const slabs = [];
  for (const s of Array.isArray(p.slabs) ? p.slabs.filter(isRecord) : []) {
    const points = (Array.isArray(s.points) ? s.points : []).map(point).filter((q) => q !== null);
    const bottom = number(s.bottom, 0);
    const top = number(s.top, bottom);
    if (points.length < 3 || top === bottom) {
      continue;
    }
    const id = unique(text(s.id), "slab", used);
    slabs.push({ id, name: text(s.name) || id, points, bottom: Math.min(bottom, top), top: Math.max(bottom, top) });
  }
  return { north: number(p.north, 0, -360, 360), height: number(p.height, 2.5, 0.5, 100), walls, windows, slabs };
}
function ownBuilding(plan) {
  const height = Math.max(plan.height, ...plan.walls.map((w) => {
    var _a;
    return (_a = w.height) != null ? _a : 0;
  }));
  return {
    floors: [
      {
        id: OWN_FLOOR,
        name: "",
        elevation: 0,
        height,
        rooms: [],
        openings: plan.windows.map((w) => ({
          id: w.id,
          name: w.name,
          room_id: "",
          edge: 0,
          offset: w.offset,
          wall: w.wall,
          width: w.width,
          type: "window",
          sill: w.sill,
          height: w.height
        })),
        furniture: [],
        outdoor: [],
        walls: plan.walls.map((w) => {
          var _a;
          return {
            id: w.id,
            a: w.a,
            b: w.b,
            thickness: w.thickness,
            height: (_a = w.height) != null ? _a : plan.height
          };
        })
      }
    ],
    settings: {
      wall_exterior: 0.3,
      wall_interior: 0.1,
      north: plan.north,
      roof: { type: "none", pitch: 0, overhang: 0 }
    }
  };
}
function buildOwnScene(plan, options = {}) {
  const scene = (0, import_scene.buildScene)(ownBuilding(plan), options);
  scene.floors = [{ id: OWN_FLOOR, name: "", elevation: 0, height: plan.height, rooms: [] }];
  for (const slab of plan.slabs) {
    let x0 = Infinity;
    let z0 = Infinity;
    let x1 = -Infinity;
    let z1 = -Infinity;
    for (const [x, z] of slab.points) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      z0 = Math.min(z0, z);
      z1 = Math.max(z1, z);
    }
    scene.prisms.push({
      kind: "slab",
      id: slab.id,
      floor: OWN_FLOOR,
      footprint: slab.points,
      y0: slab.bottom,
      y1: slab.top,
      box: [x0, z0, x1, z1]
    });
  }
  return scene;
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  EMPTY_PLAN,
  OWN_FLOOR,
  buildOwnScene,
  ownBuilding,
  readOwnPlan
});
//# sourceMappingURL=own-plan.js.map
