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
var walls_exports = {};
__export(walls_exports, {
  edgeReach: () => edgeReach,
  freeWallRoomLeft: () => freeWallRoomLeft,
  generateWalls: () => generateWalls,
  locateOnWalls: () => locateOnWalls,
  locateOpening: () => locateOpening,
  openingHost: () => openingHost,
  placeWallPlate: () => placeWallPlate,
  pointOnRoomEdge: () => pointOnRoomEdge,
  slopeTop: () => slopeTop,
  wallContinuation: () => wallContinuation
});
module.exports = __toCommonJS(walls_exports);
var import_model = require("./model");
function slopeTop(slope, x, z) {
  const dx = slope.q[0] - slope.p[0];
  const dz = slope.q[1] - slope.p[1];
  const l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? Math.min(1, Math.max(0, ((x - slope.p[0]) * dx + (z - slope.p[1]) * dz) / l2)) : 0;
  return slope.h0 + (slope.h1 - slope.h0) * t;
}
const sub = (p, q) => [p[0] - q[0], p[1] - q[1]];
const add = (p, q) => [p[0] + q[0], p[1] + q[1]];
const mul = (p, k) => [p[0] * k, p[1] * k];
const dot = (p, q) => p[0] * q[0] + p[1] * q[1];
const cross = (p, q) => p[0] * q[1] - p[1] * q[0];
const len = (p) => Math.hypot(p[0], p[1]);
const unit = (p) => {
  const l = len(p) || 1;
  return [p[0] / l, p[1] / l];
};
const leftNormal = (d) => [-d[1], d[0]];
const rightNormal = (d) => [d[1], -d[0]];
function generateWalls(rooms, options, free = []) {
  var _a, _b, _c, _d, _e;
  const eps = (_a = options.eps) != null ? _a : 5e-3;
  const warnings = [];
  const freeWalls = free.filter((w) => Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]) > 0.05);
  const verts = [];
  const vertexId = (p) => {
    for (let i = 0; i < verts.length; i++) {
      if (Math.abs(verts[i][0] - p[0]) <= eps && Math.abs(verts[i][1] - p[1]) <= eps) return i;
    }
    verts.push([p[0], p[1]]);
    return verts.length - 1;
  };
  const edges = [];
  for (const room of rooms) {
    const pts = room.points;
    if (pts.length < 3 || Math.abs((0, import_model.signedArea)(pts)) < 1e-6) continue;
    const ccw = (0, import_model.signedArea)(pts) > 0;
    const ids = pts.map(vertexId);
    for (let i = 0; i < pts.length; i++) {
      const s = ids[i];
      const e = ids[(i + 1) % pts.length];
      if (s === e) continue;
      edges.push(ccw ? { u: s, v: e, room: room.id, edge: i, forward: true } : { u: e, v: s, room: room.id, edge: i, forward: false });
    }
  }
  const freeIds = freeWalls.map((w) => [vertexId(w.a), vertexId(w.b)]);
  const splitNodes = /* @__PURE__ */ new Set();
  for (const room of rooms) {
    const pts = room.points;
    if (pts.length < 3) continue;
    ((_b = room.wall_splits) != null ? _b : []).forEach((list, i) => {
      if (!list || i >= pts.length) return;
      const a = pts[i];
      const d = sub(pts[(i + 1) % pts.length], a);
      const l = len(d);
      for (const t of list) if (t > eps && t < l - eps) splitNodes.add(vertexId(add(a, mul(d, t / l))));
    });
  }
  const segments = [];
  for (const e of edges) {
    const p = verts[e.u];
    const q = verts[e.v];
    const d = sub(q, p);
    const l = len(d);
    const dir2 = mul(d, 1 / l);
    const cuts = [];
    for (let i = 0; i < verts.length; i++) {
      if (i === e.u || i === e.v) continue;
      const w = sub(verts[i], p);
      const t = dot(w, dir2);
      if (t <= eps || t >= l - eps) continue;
      if (Math.abs(cross(dir2, w)) <= eps) cuts.push({ t, id: i });
    }
    cuts.sort((x, y) => x.t - y.t);
    const stops = [{ t: 0, id: e.u }, ...cuts, { t: l, id: e.v }];
    for (let k = 0; k + 1 < stops.length; k++) {
      const s = stops[k];
      const n = stops[k + 1];
      const t0 = e.forward ? s.t : l - n.t;
      const t1 = e.forward ? n.t : l - s.t;
      segments.push({ u: s.id, v: n.id, room: e.room, edge: e.edge, t0, t1 });
    }
  }
  const groups = /* @__PURE__ */ new Map();
  for (const s of segments) {
    const key = s.u < s.v ? `${s.u}-${s.v}` : `${s.v}-${s.u}`;
    let g = groups.get(key);
    if (!g) groups.set(key, g = []);
    g.push(s);
  }
  const src = (s) => ({ room_id: s.room, edge: s.edge, t0: s.t0, t1: s.t1 });
  const partsOf = /* @__PURE__ */ new Map();
  for (const s of segments) {
    const key = `${s.room}:${s.edge}`;
    partsOf.set(key, [...(_c = partsOf.get(key)) != null ? _c : [], s.t0].sort((a, b) => a - b));
  }
  const heightSet = (s) => {
    var _a2, _b2, _c2, _d2;
    const h = (_b2 = (_a2 = rooms.find((r) => r.id === s.room)) == null ? void 0 : _a2.wall_heights) == null ? void 0 : _b2[s.edge];
    if (!Array.isArray(h)) return h;
    const parts = (_c2 = partsOf.get(`${s.room}:${s.edge}`)) != null ? _c2 : [];
    return (_d2 = h[parts.indexOf(s.t0)]) != null ? _d2 : null;
  };
  const heightOf = (list) => {
    const hs = list.map(heightSet).filter((h) => typeof h === "number" && h > 0);
    if (hs.length) return Math.min(...hs);
    const cs = list.map((s) => {
      var _a2;
      return (_a2 = rooms.find((r) => r.id === s.room)) == null ? void 0 : _a2.ceiling_height;
    });
    return cs.every((c) => typeof c === "number" && c > 0) ? Math.max(...cs) : void 0;
  };
  const thickOf = (list) => {
    const ts = list.map((s) => {
      var _a2, _b2;
      return (_b2 = (_a2 = rooms.find((r) => r.id === s.room)) == null ? void 0 : _a2.wall_thickness) == null ? void 0 : _b2[s.edge];
    }).filter((t) => typeof t === "number" && t > 0);
    return ts.length ? Math.max(...ts) : void 0;
  };
  const slopeOf = (list) => {
    var _a2;
    for (const s of list) {
      const room = rooms.find((r) => r.id === s.room);
      const sl = (_a2 = room == null ? void 0 : room.wall_slopes) == null ? void 0 : _a2[s.edge];
      if (!room || !sl) continue;
      const p = room.points[s.edge];
      const q = room.points[(s.edge + 1) % room.points.length];
      return { p: [p[0], p[1]], q: [q[0], q[1]], h0: Math.max(0.05, sl[0]), h1: Math.max(0.05, sl[1]) };
    }
    return void 0;
  };
  const noWall = (list) => list.some((s) => heightSet(s) === 0);
  const withSlope = (list) => {
    const slope = slopeOf(list);
    return slope ? { height: Math.max(slope.h0, slope.h1), slope } : { height: heightOf(list) };
  };
  const open = [];
  let drafts = [];
  for (const g of groups.values()) {
    const first = g[0];
    const partner = g.find((s) => s !== first && s.u === first.v && s.v === first.u && s.room !== first.room);
    for (const s of g) {
      if (s !== first && s !== partner && s.room !== first.room) warnings.push(`overlap:${first.room}:${s.room}`);
    }
    if (noWall(partner ? [first, partner] : [first])) {
      if (partner) open.push([first.room, partner.room]);
      continue;
    }
    if (partner) {
      const t = (_d = thickOf([first, partner])) != null ? _d : options.interior;
      drafts.push({
        a: first.u,
        b: first.v,
        left: t / 2,
        right: t / 2,
        exterior: false,
        roomLeft: first.room,
        roomRight: partner.room,
        sources: [src(first), src(partner)],
        ...withSlope([first, partner])
      });
    } else {
      drafts.push({
        a: first.u,
        b: first.v,
        left: 0,
        right: (_e = thickOf([first])) != null ? _e : options.exterior,
        exterior: true,
        roomLeft: first.room,
        roomRight: null,
        sources: [src(first)],
        ...withSlope([first])
      });
    }
  }
  const dir = (d) => unit(sub(verts[d.b], verts[d.a]));
  for (const d of drafts) {
    if (d.exterior || d.free) continue;
    const sides = /* @__PURE__ */ new Set();
    for (const node of [d.a, d.b]) {
      for (const e of drafts) {
        if (!e.exterior || e.free || e.a !== node && e.b !== node) continue;
        if (Math.abs(cross(dir(d), dir(e))) > 1e-6) continue;
        if (e.roomLeft === d.roomLeft) sides.add("left");
        else if (e.roomLeft === d.roomRight) sides.add("right");
      }
    }
    if (sides.size !== 1) continue;
    const t = d.left + d.right;
    if (sides.has("left")) {
      d.left = 0;
      d.right = t;
    } else {
      d.left = t;
      d.right = 0;
    }
  }
  freeWalls.forEach((w, i) => {
    var _a2, _b2, _c2;
    const [ia, ib] = freeIds[i];
    if (ia === ib) return;
    const mid = [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2];
    const room = (_b2 = (_a2 = rooms.find((r) => r.points.length >= 3 && (0, import_model.pointInPolygon)(mid, r.points))) == null ? void 0 : _a2.id) != null ? _b2 : null;
    const half = ((_c2 = w.thickness) != null ? _c2 : options.interior) / 2;
    const height = typeof w.height === "number" && w.height > 0 ? w.height : void 0;
    const sl = w.slope;
    const slope = sl ? { p: [w.a[0], w.a[1]], q: [w.b[0], w.b[1]], h0: Math.max(0.05, sl[0]), h1: Math.max(0.05, sl[1]) } : void 0;
    drafts.push({ free: w.id, a: ia, b: ib, left: half, right: half, exterior: false, roomLeft: room, roomRight: room, sources: [], ...slope ? { height: Math.max(slope.h0, slope.h1), slope } : { height } });
  });
  drafts = mergeCollinear(drafts, verts, splitNodes);
  const corners = computeCorners(drafts, verts);
  const walls = drafts.map((w, i) => {
    const a = verts[w.a];
    const b = verts[w.b];
    const ca = corners.get(`${i}:a`);
    const cb = corners.get(`${i}:b`);
    const footprint = cleanPolygon([ca.right, cb.left, b, cb.right, ca.left, a], 1e-6);
    return {
      id: wallId(a, b),
      a: [a[0], a[1]],
      b: [b[0], b[1]],
      left: w.left,
      right: w.right,
      exterior: w.exterior,
      roomLeft: w.roomLeft,
      roomRight: w.roomRight,
      sources: w.sources,
      footprint,
      ...w.free ? { free: w.free } : {},
      ...w.height !== void 0 ? { height: w.height } : {},
      ...w.slope ? { slope: w.slope } : {}
    };
  });
  return { walls, warnings: [...new Set(warnings)], open };
}
function wallId(a, b) {
  const r = (x) => Math.round(x * 100);
  const [p, q] = a[0] < b[0] || a[0] === b[0] && a[1] <= b[1] ? [a, b] : [b, a];
  return `w_${r(p[0])}_${r(p[1])}_${r(q[0])}_${r(q[1])}`;
}
function flip(w) {
  return { ...w, a: w.b, b: w.a, left: w.right, right: w.left, roomLeft: w.roomRight, roomRight: w.roomLeft };
}
function mergeCollinear(drafts, verts, fixed = /* @__PURE__ */ new Set()) {
  const list = drafts.slice();
  let merged = true;
  while (merged) {
    merged = false;
    const incident = /* @__PURE__ */ new Map();
    list.forEach((w, i) => {
      for (const n of [w.a, w.b]) {
        let l = incident.get(n);
        if (!l) incident.set(n, l = []);
        l.push(i);
      }
    });
    for (const [node, ids] of incident) {
      if (ids.length !== 2 || fixed.has(node)) continue;
      let w1 = list[ids[0]];
      let w2 = list[ids[1]];
      const turned = w1.b !== node && w2.a !== node;
      if (w1.b !== node) w1 = flip(w1);
      if (w2.a !== node) w2 = flip(w2);
      if (w1.a === w2.b) continue;
      const d1 = unit(sub(verts[w1.b], verts[w1.a]));
      const d2 = unit(sub(verts[w2.b], verts[w2.a]));
      if (Math.abs(cross(d1, d2)) > 1e-6 || dot(d1, d2) <= 0) continue;
      if (w1.free || w2.free || w1.height !== w2.height || !!w1.slope || !!w2.slope || w1.exterior !== w2.exterior || w1.roomLeft !== w2.roomLeft || w1.roomRight !== w2.roomRight || Math.abs(w1.left - w2.left) > 1e-9 || Math.abs(w1.right - w2.right) > 1e-9) {
        continue;
      }
      const lined = { ...w1, b: w2.b, sources: joinSources(w1.sources, w2.sources) };
      const joined = turned ? flip(lined) : lined;
      const keep = list.filter((_, i) => i !== ids[0] && i !== ids[1]);
      keep.push(joined);
      list.length = 0;
      list.push(...keep);
      merged = true;
      break;
    }
  }
  return list;
}
function joinSources(a, b) {
  const out = a.map((s) => ({ ...s }));
  for (const s of b) {
    const same = out.find((o) => o.room_id === s.room_id && o.edge === s.edge && (Math.abs(o.t1 - s.t0) < 1e-6 || Math.abs(s.t1 - o.t0) < 1e-6));
    if (same) {
      same.t0 = Math.min(same.t0, s.t0);
      same.t1 = Math.max(same.t1, s.t1);
    } else {
      out.push({ ...s });
    }
  }
  return out;
}
function computeCorners(drafts, verts) {
  const byNode = /* @__PURE__ */ new Map();
  drafts.forEach((w, i) => {
    const d = unit(sub(verts[w.b], verts[w.a]));
    const outs = [
      [w.a, { key: `${i}:a`, d, left: w.left, right: w.right, angle: Math.atan2(d[1], d[0]) }],
      [w.b, { key: `${i}:b`, d: mul(d, -1), left: w.right, right: w.left, angle: Math.atan2(-d[1], -d[0]) }]
    ];
    for (const [node, o] of outs) {
      let l = byNode.get(node);
      if (!l) byNode.set(node, l = []);
      l.push(o);
    }
  });
  const result = /* @__PURE__ */ new Map();
  for (const [node, outs] of byNode) {
    const p = verts[node];
    outs.sort((x, y) => x.angle - y.angle);
    const square = (o) => ({
      left: add(p, mul(leftNormal(o.d), o.left)),
      right: add(p, mul(rightNormal(o.d), o.right))
    });
    for (const o of outs) result.set(o.key, square(o));
    if (outs.length < 2) continue;
    const limit = 4 * Math.max(...outs.map((o) => Math.max(o.left, o.right))) + 1e-9;
    for (let k = 0; k < outs.length; k++) {
      const o = outs[k];
      const n = outs[(k + 1) % outs.length];
      const po = add(p, mul(leftNormal(o.d), o.left));
      const pn = add(p, mul(rightNormal(n.d), n.right));
      const c = cross(o.d, n.d);
      if (Math.abs(c) < 1e-4) continue;
      const t = cross(sub(pn, po), n.d) / c;
      const corner = add(po, mul(o.d, t));
      if (len(sub(corner, p)) > limit) continue;
      result.get(o.key).left = corner;
      result.get(n.key).right = corner;
    }
  }
  return result;
}
function cleanPolygon(points, eps) {
  let pts = points.filter((p, i) => len(sub(p, points[(i + 1) % points.length])) > eps);
  let changed = true;
  while (changed && pts.length > 3) {
    changed = false;
    for (let i = 0; i < pts.length; i++) {
      const prev = pts[(i + pts.length - 1) % pts.length];
      const cur = pts[i];
      const next = pts[(i + 1) % pts.length];
      const d1 = sub(cur, prev);
      const d2 = sub(next, cur);
      if (Math.abs(cross(unit(d1), unit(d2))) < 1e-7 && dot(d1, d2) > 0) {
        pts = pts.filter((_, j) => j !== i);
        changed = true;
        break;
      }
    }
  }
  return pts;
}
function pointOnRoomEdge(room, edge, offset) {
  const p = room.points[edge];
  const q = room.points[(edge + 1) % room.points.length];
  const d = unit(sub(q, p));
  return add(p, mul(d, offset));
}
function freeWallRoomLeft(wall, rooms) {
  const d = sub(wall.b, wall.a);
  const n = leftNormal(unit(d));
  const inRoom = (p) => rooms.some((r) => r.points.length >= 3 && (0, import_model.pointInPolygon)(p, r.points));
  let left = 0;
  let right = 0;
  for (const t of [0.2, 0.5, 0.8]) {
    const p = add(wall.a, mul(d, t));
    if (inRoom(add(p, mul(n, wall.left + 0.2)))) left++;
    if (inRoom(sub(p, mul(n, wall.right + 0.2)))) right++;
  }
  if (left >= 2 && right === 0) return true;
  if (right >= 2 && left === 0) return false;
  return null;
}
function openingHost(o, rooms, free) {
  if (o.wall) {
    const w = free.find((x) => x.id === o.wall);
    if (!w || Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]) < 0.05) return null;
    const d = unit(sub(w.b, w.a));
    const room2 = { id: o.room_id, name: "", area_id: null, points: [w.a, w.b, add(w.a, [-d[1], d[0]])] };
    return { room: room2, edge: 0 };
  }
  const room = rooms.find((r) => r.id === o.room_id);
  return room && o.edge < room.points.length ? { room, edge: o.edge } : null;
}
function locateOpening(walls, o, host) {
  if (!o.wall) return locateOnWalls(walls, host.room, host.edge, o.offset);
  const wall = walls.find((w) => w.free === o.wall);
  if (!wall) return null;
  const p = pointOnRoomEdge(host.room, 0, o.offset);
  return { wall, s: dot(sub(p, wall.a), unit(sub(wall.b, wall.a))) };
}
function wallContinuation(walls, wall, atEnd) {
  if (wall.free) return null;
  const p = atEnd ? wall.b : wall.a;
  const ax = unit(sub(wall.b, wall.a));
  const at = (q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 1e-3;
  let next = null;
  for (const w of walls) {
    if (w === wall || !(at(w.a) || at(w.b))) continue;
    if (next || w.exterior !== wall.exterior || w.free || !at(atEnd ? w.a : w.b) || dot(unit(sub(w.b, w.a)), ax) < 0.9999) return null;
    if (Math.abs(w.left - wall.left) > 1e-3 || Math.abs(w.right - wall.right) > 1e-3) return null;
    next = w;
  }
  return next;
}
function edgeReach(walls, room, edge) {
  const len2 = Math.hypot(room.points[(edge + 1) % room.points.length][0] - room.points[edge][0], room.points[(edge + 1) % room.points.length][1] - room.points[edge][1]);
  return [0, len2].map((t) => {
    const hit = locateOnWalls(walls, room, edge, t);
    if (!hit) return 0;
    const l = Math.hypot(hit.wall.b[0] - hit.wall.a[0], hit.wall.b[1] - hit.wall.a[1]);
    const atEnd = hit.s > l / 2;
    if (Math.abs(hit.s - (atEnd ? l : 0)) > 1e-3) return 0;
    const next = wallContinuation(walls, hit.wall, atEnd);
    return next ? Math.hypot(next.b[0] - next.a[0], next.b[1] - next.a[1]) : 0;
  });
}
function locateOnWalls(walls, room, edge, offset) {
  for (const wall of walls) {
    const hit = wall.sources.find((s) => s.room_id === room.id && s.edge === edge && offset >= s.t0 - 1e-6 && offset <= s.t1 + 1e-6);
    if (!hit) continue;
    const p = pointOnRoomEdge(room, edge, offset);
    return { wall, s: dot(sub(p, wall.a), unit(sub(wall.b, wall.a))) };
  }
  return null;
}
function placeWallPlate(walls, f, floorHeight, base) {
  var _a;
  const a = f.rotation * Math.PI / 180;
  const front = [-Math.sin(a), Math.cos(a)];
  const d = Math.max(5e-3, f.d);
  let best = null;
  for (const w of walls) {
    const len2 = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
    if (len2 < 0.05) continue;
    const u = [(w.b[0] - w.a[0]) / len2, (w.b[1] - w.a[1]) / len2];
    const s = (f.x - w.a[0]) * u[0] + (f.z - w.a[1]) * u[1];
    if (s < -0.02 || s > len2 + 0.02) continue;
    const n = [-u[1], u[0]];
    const t = (f.x - w.a[0]) * n[0] + (f.z - w.a[1]) * n[1];
    const side = front[0] * n[0] + front[1] * n[1] >= 0 ? 1 : -1;
    if (Math.abs(front[0] * n[0] + front[1] * n[1]) < 0.5) continue;
    const face = side > 0 ? w.left : -w.right;
    const inside = t > -w.right - 1e-4 && t < w.left + 1e-4;
    const off = Math.abs(t - (face + side * (d / 2)));
    if (!inside && off > 0.03) continue;
    if (best && off >= best.off) continue;
    const px = w.a[0] + u[0] * s;
    const pz = w.a[1] + u[1] * s;
    const at = inside ? face + side * (d / 2) : t;
    const top = w.slope ? slopeTop(w.slope, f.x, f.z) : Math.min(floorHeight, (_a = w.height) != null ? _a : floorHeight);
    best = { x: px + n[0] * at, z: pz + n[1] * at, top, off };
  }
  if (!best) return { x: f.x, z: f.z, y: base };
  const y = f.mount_y == null ? Math.max(0.02, Math.min(base, best.top - 0.1, best.top - f.h - 0.02)) : base;
  return { x: best.x, z: best.z, y };
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  edgeReach,
  freeWallRoomLeft,
  generateWalls,
  locateOnWalls,
  locateOpening,
  openingHost,
  placeWallPlate,
  pointOnRoomEdge,
  slopeTop,
  wallContinuation
});
//# sourceMappingURL=walls.js.map
