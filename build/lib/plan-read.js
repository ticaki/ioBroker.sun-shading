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
var plan_read_exports = {};
__export(plan_read_exports, {
  PlanError: () => PlanError,
  planChoices: () => planChoices,
  readBuilding: () => readBuilding,
  readCovers: () => readCovers
});
module.exports = __toCommonJS(plan_read_exports);
const MAX_ITEMS = 5e3;
const MAX_SIZE = 2e3;
class PlanError extends Error {
}
const isRecord = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
function fail(text) {
  throw new PlanError(text);
}
function record(v, what) {
  return isRecord(v) ? v : fail(`${what} is missing`);
}
function list(v, what) {
  if (v === void 0 || v === null) {
    return [];
  }
  return Array.isArray(v) && v.length <= MAX_ITEMS ? v : fail(`${what} is no list or too long`);
}
function num(v, what, min = -MAX_SIZE, max = MAX_SIZE) {
  return typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : fail(`${what} is no valid number`);
}
function optNum(v, what, min = -MAX_SIZE, max = MAX_SIZE) {
  return v === void 0 || v === null ? null : num(v, what, min, max);
}
function str(v, what) {
  return typeof v === "string" && v ? v.slice(0, 200) : fail(`${what} is missing`);
}
function optStr(v) {
  return typeof v === "string" && v ? v.slice(0, 200) : null;
}
function point(v, what) {
  return Array.isArray(v) && v.length >= 2 ? [num(v[0], what), num(v[1], what)] : fail(`${what} is no point`);
}
function points(v, what) {
  return list(v, what).map((p) => point(p, what));
}
function perEdge(v, what) {
  return Array.isArray(v) ? v.map((x) => optNum(x, what, 0)) : void 0;
}
function room(v) {
  var _a;
  const r = record(v, "room");
  const id = str(r.id, "id of a room");
  const what = `room ${id}`;
  const heights = Array.isArray(r.wall_heights) ? r.wall_heights.map(
    (h) => Array.isArray(h) ? h.map((x) => optNum(x, what, 0)) : optNum(h, what, 0)
  ) : void 0;
  const slopes = Array.isArray(r.wall_slopes) ? r.wall_slopes.map(
    (s) => Array.isArray(s) && s.length === 2 ? [num(s[0], what, 0), num(s[1], what, 0)] : null
  ) : void 0;
  const splits = Array.isArray(r.wall_splits) ? r.wall_splits.map((s) => Array.isArray(s) ? s.map((x) => num(x, what, 0)) : null) : void 0;
  return {
    id,
    name: (_a = optStr(r.name)) != null ? _a : id,
    area_id: optStr(r.area_id),
    points: points(r.points, what),
    wall_heights: heights,
    wall_slopes: slopes,
    wall_splits: splits,
    ceiling_height: optNum(r.ceiling_height, what, 0),
    wall_thickness: perEdge(r.wall_thickness, what)
  };
}
function opening(v) {
  var _a, _b, _c;
  const o = record(v, "opening");
  const id = str(o.id, "id of an opening");
  const what = `opening ${id}`;
  const type = o.type === "window" || o.type === "garage" ? o.type : "door";
  return {
    id,
    room_id: str(o.room_id, `room of ${what}`),
    edge: num((_a = o.edge) != null ? _a : 0, `edge of ${what}`, 0, MAX_ITEMS),
    offset: num(o.offset, `offset of ${what}`),
    wall: optStr(o.wall),
    width: num(o.width, `width of ${what}`, 0),
    type,
    sill: (_b = optNum(o.sill, `sill of ${what}`)) != null ? _b : 0,
    height: (_c = optNum(o.height, `height of ${what}`, 0)) != null ? _c : type === "window" ? 1.2 : 2,
    style: optStr(o.style),
    cover: optStr(o.cover),
    name: optStr(o.name)
  };
}
function freeWall(v) {
  const w = record(v, "wall");
  const id = str(w.id, "id of a wall");
  const slope = Array.isArray(w.slope) && w.slope.length === 2 ? w.slope : null;
  return {
    id,
    a: point(w.a, `wall ${id}`),
    b: point(w.b, `wall ${id}`),
    thickness: optNum(w.thickness, `wall ${id}`, 0),
    height: optNum(w.height, `wall ${id}`, 0),
    slope: slope ? [num(slope[0], `wall ${id}`, 0), num(slope[1], `wall ${id}`, 0)] : null
  };
}
function furniture(v) {
  var _a, _b;
  try {
    const f = record(v, "furniture");
    const id = str(f.id, "id");
    return {
      id,
      type: (_a = optStr(f.type)) != null ? _a : "",
      name: optStr(f.name),
      x: num(f.x, id),
      z: num(f.z, id),
      rotation: (_b = optNum(f.rotation, id, -36e3, 36e3)) != null ? _b : 0,
      w: num(f.w, id, 0),
      d: num(f.d, id, 0),
      h: num(f.h, id, 0),
      mount_y: optNum(f.mount_y, id)
    };
  } catch {
    return null;
  }
}
function outdoor(v) {
  var _a;
  const a = record(v, "outdoor area");
  const id = str(a.id, "id of an outdoor area");
  return {
    id,
    type: (_a = optStr(a.type)) != null ? _a : "",
    name: optStr(a.name),
    points: points(a.points, `outdoor area ${id}`),
    height: optNum(a.height, `outdoor area ${id}`, 0),
    offset: optNum(a.offset, `outdoor area ${id}`),
    open: a.open === true
  };
}
function floor(v) {
  var _a, _b, _c;
  const f = record(v, "floor");
  const id = str(f.id, "id of a floor");
  return {
    id,
    name: (_a = optStr(f.name)) != null ? _a : id,
    elevation: (_b = optNum(f.elevation, `elevation of floor ${id}`)) != null ? _b : 0,
    height: (_c = optNum(f.height, `height of floor ${id}`, 0.5, 50)) != null ? _c : 2.5,
    rooms: list(f.rooms, `rooms of floor ${id}`).map(room),
    openings: list(f.openings, `openings of floor ${id}`).map(opening),
    furniture: list(f.furniture, `furniture of floor ${id}`).map(furniture).filter((x) => x !== null),
    outdoor: list(f.outdoor, `outdoor areas of floor ${id}`).map(outdoor),
    walls: list(f.walls, `walls of floor ${id}`).map(freeWall)
  };
}
const SHAPES = ["gable", "hip", "halfhip", "pyramid", "mansard", "pent", "flat", "parapet"];
const ENDS = ["gable", "hip", "halfhip"];
function section(v) {
  var _a, _b, _c, _d;
  const s = record(v, "roof section");
  const id = str(s.id, "id of a roof section");
  const what = `roof section ${id}`;
  const shape = (_a = SHAPES.find((x) => x === s.shape)) != null ? _a : fail(`${what} has an unknown shape`);
  const end = (e) => {
    var _a2;
    return (_a2 = ENDS.find((x) => x === e)) != null ? _a2 : null;
  };
  const pts = Array.isArray(s.points) && s.points.length >= 3 ? points(s.points, what) : null;
  return {
    id,
    x0: num(s.x0, what),
    z0: num(s.z0, what),
    x1: num(s.x1, what),
    z1: num(s.z1, what),
    shape,
    axis: s.axis === "z" ? "z" : "x",
    eave_a: num(s.eave_a, what),
    eave_b: num((_b = s.eave_b) != null ? _b : s.eave_a, what),
    pitch_a: num(s.pitch_a, what, 0, 90),
    pitch_b: num((_c = s.pitch_b) != null ? _c : s.pitch_a, what, 0, 90),
    base: num((_d = s.base) != null ? _d : s.eave_a, what),
    overhang: optNum(s.overhang, what, 0),
    overhang_sides: Array.isArray(s.overhang_sides) ? s.overhang_sides.map((x) => optNum(x, what, 0)) : null,
    flip: s.flip === true,
    points: pts,
    dormer: s.dormer === true,
    open: s.open === true,
    end_u0: end(s.end_u0),
    end_u1: end(s.end_u1),
    rotation: optNum(s.rotation, what, -36e3, 36e3),
    pivot: Array.isArray(s.pivot) ? point(s.pivot, what) : null
  };
}
function roofWindow(v) {
  const w = record(v, "roof window");
  const id = str(w.id, "id of a roof window");
  return {
    id,
    face: str(w.face, `face of roof window ${id}`),
    u: num(w.u, `roof window ${id}`),
    v: num(w.v, `roof window ${id}`),
    w: optNum(w.w, `roof window ${id}`, 0),
    h: optNum(w.h, `roof window ${id}`, 0),
    cover: optStr(w.cover),
    name: optStr(w.name)
  };
}
function planChoices(data) {
  const plans = isRecord(data) && isRecord(data.plans) ? data.plans : {};
  return Object.keys(plans).filter((id) => isRecord(plans[id]) && isRecord(plans[id].building)).map((id) => {
    var _a;
    return { id, name: (_a = optStr(plans[id].name)) != null ? _a : id };
  });
}
function readBuilding(data, plan) {
  var _a, _b, _c, _d, _e, _f;
  const choices = planChoices(data);
  const id = plan && choices.some((c) => c.id === plan) ? plan : (_a = choices[0]) == null ? void 0 : _a.id;
  if (!id) {
    return fail(plan ? `plan ${plan} is not in the file` : "the file has no plan");
  }
  const b = record(record(record(data, "file").plans, "plans")[id], "plan").building;
  const settings = record(b.settings, "settings");
  const roof = isRecord(settings.roof) ? settings.roof : {};
  const type = roof.type === "flat" || roof.type === "gable" || roof.type === "custom" ? roof.type : "none";
  return {
    floors: list(b.floors, "floors").map(floor),
    settings: {
      wall_exterior: (_b = optNum(settings.wall_exterior, "thickness of the outer walls", 0.01, 5)) != null ? _b : 0.24,
      wall_interior: (_c = optNum(settings.wall_interior, "thickness of the inner walls", 0.01, 5)) != null ? _c : 0.12,
      north: (_d = optNum(settings.north, "north", -36e3, 36e3)) != null ? _d : 0,
      roof: {
        type,
        pitch: (_e = optNum(roof.pitch, "pitch of the roof", 0, 90)) != null ? _e : 35,
        overhang: (_f = optNum(roof.overhang, "overhang of the roof", 0, 20)) != null ? _f : 0,
        ridge: roof.ridge === "short" ? "short" : null,
        sections: list(roof.sections, "roof sections").map(section),
        windows: list(roof.windows, "roof windows").map(roofWindow)
      }
    }
  };
}
function readCovers(data) {
  var _a, _b;
  const out = [];
  for (const m of isRecord(data) && Array.isArray(data.mappings) ? data.mappings : []) {
    if (!isRecord(m) || typeof m.entity_id !== "string" || !m.entity_id.startsWith("cover.")) {
      continue;
    }
    const first = (v) => {
      const a = Array.isArray(v) && isRecord(v[0]) ? v[0].id : isRecord(v) ? v.id : void 0;
      return typeof a === "string" && a ? a : void 0;
    };
    const actions = isRecord(m.actions) ? m.actions : {};
    const attributes = isRecord(m.attributes) ? m.attributes : {};
    out.push({
      entity: m.entity_id,
      name: (_a = optStr(m.name)) != null ? _a : m.entity_id,
      set: first(actions.set_cover_position),
      actual: (_b = first(attributes.current_position)) != null ? _b : typeof m.state === "string" ? m.state : void 0
    });
  }
  return out;
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  PlanError,
  planChoices,
  readBuilding,
  readCovers
});
//# sourceMappingURL=plan-read.js.map
