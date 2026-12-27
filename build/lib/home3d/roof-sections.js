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
var roof_sections_exports = {};
__export(roof_sections_exports, {
  ROOF_THICK: () => ROOF_THICK,
  activeSections: () => activeSections,
  coversIn: () => coversIn,
  crossAsWing: () => crossAsWing,
  cutHole: () => cutHole,
  cutUnder: () => cutUnder,
  dormerHole: () => dormerHole,
  dormerHoles: () => dormerHoles,
  dormerParent: () => dormerParent,
  effectiveDormer: () => effectiveDormer,
  endRuns: () => endRuns,
  floorOutline: () => floorOutline,
  headroomLines: () => headroomLines,
  lineOutside: () => lineOutside,
  meetLine: () => meetLine,
  offsetPolygon: () => offsetPolygon,
  onSection: () => onSection,
  polygonBox: () => polygonBox,
  proposeDormer: () => proposeDormer,
  ridgeHeight: () => ridgeHeight,
  roofRider: () => roofRider,
  roofSectionsFromRooms: () => roofSectionsFromRooms,
  roofUnderAt: () => roofUnderAt,
  sectionAbove: () => sectionAbove,
  sectionCovers: () => sectionCovers,
  sectionCutsBelow: () => sectionCutsBelow,
  sectionEnds: () => sectionEnds,
  sectionFloor: () => sectionFloor,
  sectionFrame: () => sectionFrame,
  sectionGeometry: () => sectionGeometry,
  sectionHeightAt: () => sectionHeightAt,
  sectionOverhang: () => sectionOverhang,
  sectionPolygon: () => sectionPolygon,
  sectionProfile: () => sectionProfile,
  sectionTurn: () => sectionTurn,
  sectionUV: () => sectionUV,
  sectionsCut: () => sectionsCut,
  turnPoint: () => turnPoint,
  turnSectionAbout: () => turnSectionAbout,
  turnedDormer: () => turnedDormer,
  wallTopUnder: () => wallTopUnder,
  wingJunction: () => wingJunction,
  wingSection: () => wingSection
});
module.exports = __toCommonJS(roof_sections_exports);
var import_model = require("./model");
var import_walls = require("./walls");
const DEG = Math.PI / 180;
function sectionTurn(s) {
  var _a, _b;
  const a = (_a = s.rotation) != null ? _a : 0;
  if (!a || s.points && s.points.length >= 3) return null;
  const r = a * DEG;
  return { p: (_b = s.pivot) != null ? _b : [(s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2], c: Math.cos(r), s: Math.sin(r) };
}
function turnPoint(t, q, back = false) {
  if (!t) return q;
  const dx = q[0] - t.p[0];
  const dz = q[1] - t.p[1];
  const sn = back ? -t.s : t.s;
  return [t.p[0] + dx * t.c - dz * sn, t.p[1] + dx * sn + dz * t.c];
}
function sectionFrame(s) {
  const x0 = Math.min(s.x0, s.x1);
  const x1 = Math.max(s.x0, s.x1);
  const z0 = Math.min(s.z0, s.z1);
  const z1 = Math.max(s.z0, s.z1);
  const t = sectionTurn(s);
  const plain = s.axis === "x" ? (u, v) => [u, s.flip ? z1 - v : z0 + v] : (u, v) => [s.flip ? x1 - v : x0 + v, u];
  const at = t ? (u, v) => turnPoint(t, plain(u, v)) : plain;
  return s.axis === "x" ? { u0: x0, u1: x1, w: z1 - z0, at } : { u0: z0, u1: z1, w: x1 - x0, at };
}
function onSection(s, x, z, margin = 1e-6) {
  const [u, v] = sectionUV(s, x, z);
  const fr = sectionFrame({ ...s, rotation: 0 });
  return u >= fr.u0 - margin && u <= fr.u1 + margin && v >= -margin && v <= fr.w + margin;
}
function sectionProfile(s) {
  const w = sectionFrame(s).w;
  const ea = s.eave_a;
  const eb = s.eave_b;
  const ta = Math.tan(Math.min(80, Math.max(0, s.pitch_a)) * DEG);
  const tb = Math.tan(Math.min(80, Math.max(0, s.pitch_b)) * DEG);
  if (s.shape === "flat" || s.shape === "parapet") return { vr: w / 2, rh: ea, y: () => ea };
  if (s.shape === "pent") return { vr: w, rh: ea + w * ta, y: (v) => ea + v * ta };
  if (s.shape === "mansard") {
    const m = mansardParts(w, ea, eb, ta, tb);
    return { vr: m.vr, rh: m.rh, y: m.y };
  }
  const vr = ta + tb > 1e-6 ? Math.min(w, Math.max(0, (eb - ea + w * tb) / (ta + tb))) : w / 2;
  const rh = ea + vr * ta;
  return { vr, rh, y: (v) => v <= vr ? ea + v * ta : eb + (w - v) * tb };
}
function activeSections(b) {
  var _a;
  const roof = b.settings.roof;
  return roof.type === void 0 || roof.type === "custom" ? (_a = roof.sections) != null ? _a : [] : [];
}
const ROOF_THICK = 0.14;
const ROOF_NEAR = 0.03;
function sectionCutsBelow(s, ceiling) {
  return !s.open && Math.min(s.base, s.eave_a, s.eave_b) < ceiling - 0.05;
}
function sectionAbove(s, level) {
  return sectionProfile(s).rh - ROOF_THICK > level + 0.01;
}
function roofUnderAt(b, x, z, level) {
  var _a, _b, _c, _d, _e, _f, _g, _h, _i, _j, _k;
  let best = null;
  let beside = null;
  const o = Math.max(0, (_a = b.settings.roof.overhang) != null ? _a : 0);
  for (const s of activeSections(b)) {
    if (s.open) continue;
    if (level !== void 0 && !sectionAbove(s, level)) continue;
    const own = s.points && s.points.length >= 3 ? null : (_b = s.overhang_sides) != null ? _b : null;
    const set = (i) => typeof (own == null ? void 0 : own[i]) === "number" ? Math.max(0, own[i]) : null;
    const [u, v] = sectionUV(s, x, z);
    const fr = sectionFrame({ ...s, rotation: 0 });
    const m = 1e-6;
    const [u0, u1, v0, v1] = [fr.u0 - ((_c = set(2)) != null ? _c : 0), fr.u1 + ((_d = set(3)) != null ? _d : 0), -((_e = set(0)) != null ? _e : 0), fr.w + ((_f = set(1)) != null ? _f : 0)];
    const off = Math.max(u0 - u, u - u1, v0 - v, v - v1);
    const shaped = !!s.points && s.points.length >= 3;
    if (off > (shaped ? m : ROOF_NEAR)) continue;
    if (shaped && !(0, import_model.pointInPolygon)([x, z], s.points)) continue;
    const flat = s.shape === "flat" || s.shape === "parapet";
    const so = Math.max(0, (_g = s.overhang) != null ? _g : o);
    const [cu, cv] = [Math.min(u1, Math.max(u0, u)), Math.min(v1, Math.max(v0, v))];
    const planes = flat ? null : sectionHeightAt(sectionGeometry(s, { a: (_h = set(0)) != null ? _h : so, b: (_i = set(1)) != null ? _i : so, u0: (_j = set(2)) != null ? _j : so, u1: (_k = set(3)) != null ? _k : so }), cu, cv);
    const y = (planes != null ? planes : sectionProfile(s).y(cv)) - ROOF_THICK;
    if (off > m) beside = beside === null ? y : Math.max(beside, y);
    else best = best === null ? y : Math.max(best, y);
  }
  return best !== null && beside !== null && beside > best ? beside : best;
}
function headroomLines(b, level, headroom) {
  const out = [];
  for (const s of activeSections(b)) {
    if (s.open || s.shape === "flat" || s.shape === "parapet" || s.shape === "mansard") continue;
    const fr = sectionFrame(s);
    const pr = sectionProfile(s);
    const target = level + headroom + ROOF_THICK;
    const vs = [];
    const ta = Math.tan(Math.min(80, Math.max(0, s.pitch_a)) * DEG);
    const tb = Math.tan(Math.min(80, Math.max(0, s.pitch_b)) * DEG);
    if (ta > 1e-6) vs.push((target - s.eave_a) / ta);
    if (s.shape === "gable" && tb > 1e-6) vs.push(fr.w - (target - s.eave_b) / tb);
    for (const v of vs) {
      if (v <= 0.01 || v >= fr.w - 0.01) continue;
      if (s.shape === "gable" && Math.abs(pr.y(v) - target) > 1e-6) continue;
      out.push([fr.at(fr.u0, v), fr.at(fr.u1, v)]);
    }
  }
  return out;
}
function offsetPolygon(points, d) {
  const n = points.length;
  if (n < 3 || Math.abs(d) < 1e-9) return points.map((p) => [p[0], p[1]]);
  const sign = (0, import_model.polygonArea)(points) >= 0 ? 1 : -1;
  const out = [];
  for (let i = 0; i < n; i++) {
    const p = points[(i + n - 1) % n];
    const q = points[i];
    const r = points[(i + 1) % n];
    const d1 = unitOf([q[0] - p[0], q[1] - p[1]]);
    const d2 = unitOf([r[0] - q[0], r[1] - q[1]]);
    const n1 = [d1[1] * sign, -d1[0] * sign];
    const n2 = [d2[1] * sign, -d2[0] * sign];
    const bx = n1[0] + n2[0];
    const bz = n1[1] + n2[1];
    const bl = Math.hypot(bx, bz);
    if (bl < 1e-6) {
      out.push([q[0] + n1[0] * d, q[1] + n1[1] * d]);
      continue;
    }
    const cos = (bx * n1[0] + bz * n1[1]) / bl;
    const k = Math.min(4, 1 / Math.max(0.25, cos));
    out.push([q[0] + bx / bl * d * k, q[1] + bz / bl * d * k]);
  }
  return out;
}
function unitOf(p) {
  const l = Math.hypot(p[0], p[1]) || 1;
  return [p[0] / l, p[1] / l];
}
function sectionPolygon(s, overhang) {
  if (s.points && s.points.length >= 3) return offsetPolygon(s.points, overhang);
  const x0 = Math.min(s.x0, s.x1) - overhang;
  const x1 = Math.max(s.x0, s.x1) + overhang;
  const z0 = Math.min(s.z0, s.z1) - overhang;
  const z1 = Math.max(s.z0, s.z1) + overhang;
  const t = sectionTurn(s);
  return [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map((p) => turnPoint(t, p));
}
function polygonBox(points) {
  const xs = points.map((p) => p[0]);
  const zs = points.map((p) => p[1]);
  return { x0: Math.min(...xs), z0: Math.min(...zs), x1: Math.max(...xs), z1: Math.max(...zs) };
}
function floorOutline(rooms, free, exterior, interior) {
  var _a, _b;
  const walls = (0, import_walls.generateWalls)(rooms, { exterior, interior }, free).walls.filter((w) => w.exterior && !w.free);
  if (!walls.length) return null;
  const key = (p) => `${Math.round(p[0] * 1e3)}:${Math.round(p[1] * 1e3)}`;
  const at = /* @__PURE__ */ new Map();
  const segs = walls.map((w) => ({ a: w.a, b: w.b }));
  for (const w of segs) for (const p of [w.a, w.b]) at.set(key(p), [...(_a = at.get(key(p))) != null ? _a : [], w]);
  const used = /* @__PURE__ */ new Set();
  let best = null;
  for (const start of segs) {
    if (used.has(start)) continue;
    used.add(start);
    const loop = [start.a, start.b];
    let cur = start.b;
    for (; ; ) {
      const next = ((_b = at.get(key(cur))) != null ? _b : []).find((w) => !used.has(w));
      if (!next) break;
      used.add(next);
      cur = key(next.a) === key(cur) ? next.b : next.a;
      if (key(cur) === key(loop[0])) break;
      loop.push(cur);
    }
    if (loop.length >= 3 && key(cur) === key(loop[0])) {
      if (!best || Math.abs((0, import_model.polygonArea)(loop)) > Math.abs((0, import_model.polygonArea)(best))) best = loop;
    }
  }
  if (!best) return null;
  const clean = [];
  for (let i = 0; i < best.length; i++) {
    const p = best[(i + best.length - 1) % best.length];
    const q = best[i];
    const r = best[(i + 1) % best.length];
    const cross = (q[0] - p[0]) * (r[1] - q[1]) - (q[1] - p[1]) * (r[0] - q[0]);
    if (Math.abs(cross) > 1e-6) clean.push(q);
  }
  return clean.length >= 3 ? offsetPolygon(clean, exterior) : null;
}
const MANSARD_UPPER = Math.tan(30 * DEG);
function mansardParts(w, ea, eb, ta, tb) {
  const vla = Math.min(w * 0.3, ta > 1e-6 ? 2.4 / ta : w * 0.3);
  const vlb = Math.min(w * 0.3, tb > 1e-6 ? 2.4 / tb : w * 0.3);
  const yla = ea + vla * ta;
  const ylb = eb + vlb * tb;
  const vr = Math.min(w - vlb, Math.max(vla, (ylb - yla + MANSARD_UPPER * (w - vlb + vla)) / (2 * MANSARD_UPPER)));
  const rh = yla + (vr - vla) * MANSARD_UPPER;
  const y = (v) => v <= vla ? ea + v * ta : v <= vr ? yla + (v - vla) * MANSARD_UPPER : v <= w - vlb ? ylb + (w - vlb - v) * MANSARD_UPPER : eb + (w - v) * tb;
  return { vla, vlb, yla, ylb, vr, rh, y };
}
function sectionGeometry(s, ov) {
  var _a, _b;
  const fr = sectionFrame(s);
  const pr = sectionProfile(s);
  const w = fr.w;
  const oa = Math.max(0, ov.a);
  const ob = Math.max(0, ov.b);
  const U0 = fr.u0 - Math.max(0, ov.u0);
  const U1 = fr.u1 + Math.max(0, ov.u1);
  const at = (u, v) => [u, v, pr.y(v)];
  const a0 = at(U0, -oa);
  const a1 = at(U1, -oa);
  const b1 = at(U1, w + ob);
  const b0 = at(U0, w + ob);
  const ta = Math.tan(Math.min(80, Math.max(0, s.pitch_a)) * DEG);
  const tb = Math.tan(Math.min(80, Math.max(0, s.pitch_b)) * DEG);
  if (s.shape === "pent") {
    const c = [a0, a1, b1, b0];
    const pg = [[0, pr.y(0)], [w, pr.y(w)]];
    return { faces: [c], rim: c, ridges: [[b1, b0]], gable: pg, gables: [pg, pg] };
  }
  if (s.shape === "pyramid") {
    const rs = [(fr.u0 + fr.u1) / 2, pr.vr, pr.rh];
    return { faces: [[a0, a1, rs], [a1, b1, rs], [b1, b0, rs], [b0, a0, rs]], rim: [a0, a1, b1, b0], ridges: [[a0, rs], [b0, rs], [a1, rs], [b1, rs]], gable: null, gables: [null, null] };
  }
  if (s.shape === "mansard") {
    const m = mansardParts(w, s.eave_a, s.eave_b, ta, tb);
    const mg = [[0, pr.y(0)], [m.vla, m.yla], [m.vr, m.rh], [w - m.vlb, m.ylb], [w, pr.y(w)]];
    const la0 = [U0, m.vla, m.yla];
    const la1 = [U1, m.vla, m.yla];
    const lb0 = [U0, w - m.vlb, m.ylb];
    const lb1 = [U1, w - m.vlb, m.ylb];
    const r02 = [U0, m.vr, m.rh];
    const r12 = [U1, m.vr, m.rh];
    return {
      faces: [
        [a0, a1, la1, la0],
        [la0, la1, r12, r02],
        [r02, r12, lb1, lb0],
        [lb0, lb1, b1, b0]
      ],
      rim: [a0, a1, la1, r12, lb1, b1, b0, lb0, r02, la0],
      ridges: [[r02, r12], [la0, la1], [lb0, lb1]],
      gable: mg,
      gables: [mg, mg]
    };
  }
  const [e0, e1] = (_a = sectionEnds(s)) != null ? _a : ["gable", "gable"];
  const run = endRuns(s, [e0, e1]);
  const r0 = e0 === "gable" ? [U0, pr.vr, pr.rh] : [fr.u0 + run.d0, pr.vr, pr.rh];
  const r1 = e1 === "gable" ? [U1, pr.vr, pr.rh] : [fr.u1 - run.d1, pr.vr, pr.rh];
  const ha0 = [U0, run.vah, run.yh];
  const hb0 = [U0, run.vbh, run.yh];
  const ha1 = [U1, run.vah, run.yh];
  const hb1 = [U1, run.vbh, run.yh];
  const half0 = e0 === "halfhip";
  const half1 = e1 === "halfhip";
  const faces = [
    [a0, a1, ...half1 ? [ha1] : [], r1, r0, ...half0 ? [ha0] : []],
    [r0, r1, ...half1 ? [hb1] : [], b1, b0, ...half0 ? [hb0] : []]
  ];
  if (e0 === "hip") faces.push([b0, a0, r0]);
  if (half0) faces.push([hb0, ha0, r0]);
  if (e1 === "hip") faces.push([a1, b1, r1]);
  if (half1) faces.push([ha1, hb1, r1]);
  const rim = [a0, a1, ...e1 === "gable" ? [r1] : half1 ? [ha1, hb1] : [], b1, b0, ...e0 === "gable" ? [r0] : half0 ? [hb0, ha0] : []];
  const ridges = [[r0, r1]];
  if (e0 === "hip") ridges.push([a0, r0], [b0, r0]);
  if (half0) ridges.push([ha0, r0], [hb0, r0]);
  if (e1 === "hip") ridges.push([a1, r1], [b1, r1]);
  if (half1) ridges.push([ha1, r1], [hb1, r1]);
  const full = [[0, pr.y(0)], [pr.vr, pr.rh], [w, pr.y(w)]];
  const cut = [[0, pr.y(0)], [run.vah, run.yh], [run.vbh, run.yh], [w, pr.y(w)]];
  const endWall = (e) => e === "gable" ? full : e === "halfhip" ? cut : null;
  const gables = [endWall(e0), endWall(e1)];
  return { faces, rim, ridges, gable: (_b = gables[0]) != null ? _b : gables[1], gables };
}
function sectionEnds(s) {
  if (s.shape !== "gable" && s.shape !== "hip" && s.shape !== "halfhip") return null;
  const own = s.shape;
  const ok = (e) => e === "gable" || e === "hip" || e === "halfhip" ? e : own;
  return [ok(s.end_u0), ok(s.end_u1)];
}
function endRuns(s, ends) {
  const fr = sectionFrame(s);
  const pr = sectionProfile(s);
  const w = fr.w;
  const ta = Math.tan(Math.min(80, Math.max(0, s.pitch_a)) * DEG);
  const tb = Math.tan(Math.min(80, Math.max(0, s.pitch_b)) * DEG);
  const len = fr.u1 - fr.u0;
  const cap = ends[0] !== "gable" && ends[1] !== "gable" ? len / 2 : len;
  const low = Math.min(pr.y(0), pr.y(w));
  const yh = low + (pr.rh - low) * 0.55;
  const vah = ta > 1e-6 ? Math.min(pr.vr, (yh - s.eave_a) / ta) : pr.vr;
  const vbh = tb > 1e-6 ? Math.max(pr.vr, w - (yh - s.eave_b) / tb) : pr.vr;
  const hip = Math.min(cap, Math.min(pr.vr, w - pr.vr) || w / 2);
  const half = Math.min(cap - 0.1, (pr.rh - yh) / Math.max(0.2, ta));
  const d = (e) => e === "hip" ? hip : e === "halfhip" ? half : 0;
  return { d0: d(ends[0]), d1: d(ends[1]), yh, vah, vbh };
}
function sectionHeightAt(geom, u, v) {
  let best = null;
  for (const f of geom.faces) {
    if (!(0, import_model.pointInPolygon)([u, v], f.map((q) => [q[0], q[1]]))) continue;
    const [p0, p1] = f;
    const p2 = f.slice(2).find((q) => Math.abs((p1[0] - p0[0]) * (q[1] - p0[1]) - (p1[1] - p0[1]) * (q[0] - p0[0])) > 1e-9);
    if (!p2) continue;
    const ax = p1[0] - p0[0];
    const ay = p1[2] - p0[2];
    const az = p1[1] - p0[1];
    const bx = p2[0] - p0[0];
    const by = p2[2] - p0[2];
    const bz = p2[1] - p0[1];
    const nx = ay * bz - az * by;
    const ny = az * bx - ax * bz;
    const nz = ax * by - ay * bx;
    if (Math.abs(ny) < 1e-9) continue;
    const y = p0[2] - (nx * (u - p0[0]) + nz * (v - p0[1])) / ny;
    best = best === null ? y : Math.min(best, y);
  }
  return best;
}
function turnSectionAbout(s, delta, p) {
  var _a, _b;
  const r = delta * DEG;
  const t = { p, c: Math.cos(r), s: Math.sin(r) };
  if (s.points && s.points.length >= 3) return { ...s, points: s.points.map((q3) => turnPoint(t, q3)), ...polygonBox(s.points.map((q3) => turnPoint(t, q3))) };
  const q = (_a = s.pivot) != null ? _a : [(s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2];
  const q2 = turnPoint(t, q);
  const dx = q2[0] - q[0];
  const dz = q2[1] - q[1];
  let a = ((((_b = s.rotation) != null ? _b : 0) + delta) % 360 + 360) % 360;
  if (a > 180) a -= 360;
  return { ...s, x0: s.x0 + dx, x1: s.x1 + dx, z0: s.z0 + dz, z1: s.z1 + dz, pivot: q2, rotation: Math.abs(a) < 1e-9 ? 0 : a };
}
function sectionUV(s, px, pz) {
  const [x, z] = turnPoint(sectionTurn(s), [px, pz], true);
  const x0 = Math.min(s.x0, s.x1);
  const x1 = Math.max(s.x0, s.x1);
  const z0 = Math.min(s.z0, s.z1);
  const z1 = Math.max(s.z0, s.z1);
  return s.axis === "x" ? [x, s.flip ? z1 - z : z - z0] : [z, s.flip ? x1 - x : x - x0];
}
function polygonBoxOf(s) {
  return { x0: Math.min(s.x0, s.x1), x1: Math.max(s.x0, s.x1), z0: Math.min(s.z0, s.z1), z1: Math.max(s.z0, s.z1) };
}
function dormerParent(sections, d) {
  const [cx, cz] = turnPoint(sectionTurn(d), [(d.x0 + d.x1) / 2, (d.z0 + d.z1) / 2]);
  const area = (s) => Math.abs((s.x1 - s.x0) * (s.z1 - s.z0));
  let best = null;
  for (const s of sections) {
    if (s === d || s.dormer || s.open || s.shape === "flat" || s.shape === "parapet" || area(s) < area(d) * 1.5) continue;
    if (!onSection(s, cx, cz)) continue;
    if (!best || area(s) < area(best)) best = s;
  }
  return best;
}
function dormerHole(parent, d) {
  const corners = sectionPolygon(d, 0).map((p) => sectionUV(parent, p[0], p[1]));
  const u0 = Math.min(...corners.map((c) => c[0]));
  const u1 = Math.max(...corners.map((c) => c[0]));
  const v0 = Math.min(...corners.map((c) => c[1]));
  const v1 = Math.max(...corners.map((c) => c[1]));
  return u1 - u0 < 0.1 || v1 - v0 < 0.1 ? null : { u0, u1, v0, v1 };
}
function proposeDormer(parent, side, id, along) {
  const turn = sectionTurn(parent);
  const fr = sectionFrame({ ...parent, rotation: 0 });
  const pr = sectionProfile(parent);
  const W = 2;
  const u = Math.max(fr.u0 + 0.3, Math.min(fr.u1 - W - 0.3, (along != null ? along : (fr.u0 + fr.u1) / 2) - W / 2));
  const eave = side === "a" ? parent.eave_a : parent.eave_b;
  const pitch = side === "a" ? parent.pitch_a : parent.pitch_b;
  const dEave = eave + 1.4;
  const rise = W / 2 * Math.tan(35 * DEG);
  const ridge = dEave + rise;
  const run = Math.max(0.8, Math.min(fr.w / 2 - 0.2, (ridge - eave) / Math.max(0.15, Math.tan(Math.min(80, pitch) * DEG))));
  const v0 = side === "a" ? 0 : fr.w - run;
  const v1 = side === "a" ? run : fr.w;
  const p = fr.at(u, v0);
  const q = fr.at(u + W, v1);
  return {
    id,
    x0: Math.round(Math.min(p[0], q[0]) * 100) / 100,
    z0: Math.round(Math.min(p[1], q[1]) * 100) / 100,
    x1: Math.round(Math.max(p[0], q[0]) * 100) / 100,
    z1: Math.round(Math.max(p[1], q[1]) * 100) / 100,
    shape: "gable",
    // the dormer's ridge runs into the slope: across the parent's ridge
    axis: parent.axis === "x" ? "z" : "x",
    eave_a: Math.round(dEave * 100) / 100,
    eave_b: Math.round(dEave * 100) / 100,
    pitch_a: 35,
    pitch_b: 35,
    base: Math.round(pr.y(side === "a" ? 0 : fr.w) * 100) / 100,
    overhang: 0.15,
    dormer: true,
    ...turn ? { rotation: parent.rotation, pivot: turn.p } : {}
  };
}
function effectiveDormer(parent, d) {
  if (d.shape === "flat" || d.shape === "parapet") return d;
  const fr = sectionFrame(d);
  const rh = sectionProfile(d).rh;
  const pg = sectionGeometry(parent, { u0: 0, u1: 0, a: 0, b: 0 });
  const ppr = sectionProfile(parent);
  const h = (u) => {
    var _a;
    const [x, z] = fr.at(u, fr.w / 2);
    const [pu, pv] = sectionUV(parent, x, z);
    return (_a = sectionHeightAt(pg, pu, pv)) != null ? _a : ppr.y(pv);
  };
  const frontIsU0 = h(fr.u0) <= h(fr.u1);
  const front = frontIsU0 ? fr.u0 : fr.u1;
  const rear = frontIsU0 ? fr.u1 : fr.u0;
  const dir = frontIsU0 ? 1 : -1;
  const depth = Math.abs(rear - front);
  let meet = rear;
  for (let t2 = 0.5; t2 < depth; t2 += 0.05) {
    if (h(front + dir * t2) >= rh - 0.02) {
      meet = front + dir * t2;
      break;
    }
  }
  if (Math.abs(meet - rear) < 0.05) return d;
  const t = sectionTurn(d);
  const copy = { ...d, ...t ? { pivot: t.p } : {} };
  if (d.axis === "x") {
    if (rear === fr.u1) copy.x1 = meet;
    else copy.x0 = meet;
  } else if (rear === fr.u1) copy.z1 = meet;
  else copy.z0 = meet;
  return copy;
}
function dormerHoles(parent, d) {
  const eff = effectiveDormer(parent, d);
  const fr = sectionFrame(eff);
  const dpr = sectionProfile(eff);
  const pg = sectionGeometry(parent, { u0: 0, u1: 0, a: 0, b: 0 });
  const ppr = sectionProfile(parent);
  const hp = (u) => {
    var _a;
    const [x, z] = fr.at(u, fr.w / 2);
    const [pu, pv] = sectionUV(parent, x, z);
    return (_a = sectionHeightAt(pg, pu, pv)) != null ? _a : ppr.y(pv);
  };
  const frontIsU0 = hp(fr.u0) <= hp(fr.u1);
  const depth = fr.u1 - fr.u0;
  const out = [];
  const n = Math.max(1, Math.ceil(depth / 0.15));
  for (let i = 0; i < n; i++) {
    const t0 = depth * i / n;
    const t1 = depth * (i + 1) / n;
    const uA = frontIsU0 ? fr.u0 + t0 : fr.u1 - t0;
    const uB = frontIsU0 ? fr.u0 + t1 : fr.u1 - t1;
    const level = hp(uB);
    let vmin = Infinity;
    let vmax = -Infinity;
    for (let k = 0; k <= 40; k++) {
      const v = fr.w * k / 40;
      if (dpr.y(v) > level + 0.02) {
        vmin = Math.min(vmin, v);
        vmax = Math.max(vmax, v);
      }
    }
    if (!(vmax - vmin > 0.05)) continue;
    const p = fr.at(uA, vmin);
    const q = fr.at(uB, vmax);
    const a = sectionUV(parent, p[0], p[1]);
    const b = sectionUV(parent, q[0], q[1]);
    out.push({ u0: Math.min(a[0], b[0]), u1: Math.max(a[0], b[0]), v0: Math.min(a[1], b[1]), v1: Math.max(a[1], b[1]) });
  }
  return out;
}
function clipUV(poly, axis, limit, keepBelow) {
  const inside = (p) => keepBelow ? p[axis] <= limit + 1e-9 : p[axis] >= limit - 1e-9;
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    const pi = inside(p);
    const qi = inside(q);
    if (pi) out.push(p);
    if (pi !== qi) {
      const t = (limit - p[axis]) / (q[axis] - p[axis]);
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t]);
    }
  }
  return out;
}
function cutHole(face, h) {
  const left = clipUV(face, 0, h.u0, true);
  const right = clipUV(face, 0, h.u1, false);
  const middle = clipUV(clipUV(face, 0, h.u0, false), 0, h.u1, true);
  const below = clipUV(middle, 1, h.v0, true);
  const above = clipUV(middle, 1, h.v1, false);
  return [left, right, below, above].filter((p) => p.length >= 3 && Math.abs((0, import_model.polygonArea)(p.map((q) => [q[0], q[1]]))) > 1e-6);
}
function sectionOverhang(b, s, overhang) {
  var _a;
  const fr = sectionFrame(s);
  const taller = b.floors.flatMap((f) => f.rooms.filter((r) => r.points.length >= 3 && f.elevation + f.height > s.base + 0.05));
  const ext = b.settings.wall_exterior;
  const outer = taller.map((r) => {
    var _a2;
    return offsetPolygon(r.points, Math.max(ext, ...((_a2 = r.wall_thickness) != null ? _a2 : []).map((t) => t != null ? t : 0)) + 0.01);
  });
  const d = 0.35;
  const hits = (at, depth) => {
    if (taller.some((r) => (0, import_model.pointInPolygon)(at(d), r.points))) return true;
    const inside = at(-Math.min(0.3, depth / 2));
    return outer.some((o) => !(0, import_model.pointInPolygon)(inside, o) && [0.05, 0.2, d].some((k) => (0, import_model.pointInPolygon)(at(k), o)));
  };
  const ts = [0.15, 0.5, 0.85];
  const along = ts.map((t) => fr.u0 + (fr.u1 - fr.u0) * t);
  const across = ts.map((t) => fr.w * t);
  const blocked = (side) => {
    if (side === "a") return along.some((u) => hits((k) => fr.at(u, -k), fr.w));
    if (side === "b") return along.some((u) => hits((k) => fr.at(u, fr.w + k), fr.w));
    if (side === "u0") return across.some((v) => hits((k) => fr.at(fr.u0 - k, v), fr.u1 - fr.u0));
    return across.some((v) => hits((k) => fr.at(fr.u1 + k, v), fr.u1 - fr.u0));
  };
  const own = (_a = s.overhang_sides) != null ? _a : null;
  const pick = (i, side) => {
    const set = own == null ? void 0 : own[i];
    return typeof set === "number" ? Math.max(0, set) : blocked(side) ? 0 : overhang;
  };
  return { a: pick(0, "a"), b: pick(1, "b"), u0: pick(2, "u0"), u1: pick(3, "u1") };
}
function wallTopUnder(b, x0, z0, x1, z1) {
  const pts = [];
  for (const u of [0.2, 0.5, 0.8]) for (const v of [0.2, 0.5, 0.8]) pts.push([x0 + (x1 - x0) * u, z0 + (z1 - z0) * v]);
  const tops = b.floors.filter((f) => f.rooms.some((r) => r.points.length >= 3 && pts.some((p) => (0, import_model.pointInPolygon)(p, r.points)))).map((f) => f.elevation + f.height);
  return tops.length ? Math.max(...tops) : null;
}
function sectionFloor(b, sec) {
  var _a;
  const floors = b.floors.filter((f) => f.rooms.length > 0).sort((p, q) => p.elevation - q.elevation);
  return (_a = [...floors].reverse().find((f) => f.elevation < sec.base - 0.05)) != null ? _a : floors[0];
}
function ridgeHeight(s) {
  return sectionProfile(s).rh;
}
function roofSectionsFromRooms(b, makeId = (i) => `roof_${i + 1}`) {
  var _a, _b;
  const pitch = (_b = (_a = b.settings.roof) == null ? void 0 : _a.pitch) != null ? _b : 35;
  const ext = b.settings.wall_exterior;
  const floors = b.floors.filter((f) => f.rooms.some((r) => r.points.length >= 3)).sort((p, q) => q.elevation - p.elevation);
  const out = [];
  const above = [];
  const round = (v) => Math.round(v * 1e3) / 1e3;
  for (const floor of floors) {
    const rooms = floor.rooms.filter((r) => r.points.length >= 3);
    const xs = [...new Set(rooms.flatMap((r) => r.points.map((p) => round(p[0]))))].sort((p, q) => p - q);
    const zs = [...new Set(rooms.flatMap((r) => r.points.map((p) => round(p[1]))))].sort((p, q) => p - q);
    const nx = xs.length - 1;
    const nz = zs.length - 1;
    const inside = (rs, p) => rs.some((r) => (0, import_model.pointInPolygon)(p, r.points));
    const covered = [];
    for (let j = 0; j < nz; j++) {
      covered.push([]);
      for (let i = 0; i < nx; i++) {
        const c = [(xs[i] + xs[i + 1]) / 2, (zs[j] + zs[j + 1]) / 2];
        covered[j].push(inside(rooms, c) && !inside(above, c));
      }
    }
    const used = covered.map((row) => row.map(() => false));
    const free = (i, j) => covered[j][i] && !used[j][i];
    const top = floor.elevation + floor.height;
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        if (!free(i, j)) continue;
        let i2 = i;
        while (i2 + 1 < nx && free(i2 + 1, j)) i2++;
        let j2 = j;
        while (j2 + 1 < nz && Array.from({ length: i2 - i + 1 }, (_, k) => free(i + k, j2 + 1)).every(Boolean)) j2++;
        for (let jj = j; jj <= j2; jj++) for (let ii = i; ii <= i2; ii++) used[jj][ii] = true;
        const x0 = xs[i] - ext;
        const x1 = xs[i2 + 1] + ext;
        const z0 = zs[j] - ext;
        const z1 = zs[j2 + 1] + ext;
        if (Math.min(x1 - x0, z1 - z0) < 0.8) continue;
        out.push({
          id: makeId(out.length),
          x0: round(x0),
          z0: round(z0),
          x1: round(x1),
          z1: round(z1),
          shape: "gable",
          axis: x1 - x0 >= z1 - z0 ? "x" : "z",
          eave_a: round(top),
          eave_b: round(top),
          pitch_a: pitch,
          pitch_b: pitch,
          base: round(top),
          overhang: null
        });
      }
    }
    above.push(...rooms);
  }
  return out;
}
function roofRider(b, floor, sectionIds) {
  var _a, _b, _c;
  const all = (_a = b.settings.roof.sections) != null ? _a : [];
  const mine = all.filter((s) => sectionIds.includes(s.id)).map((s) => {
    var _a2;
    return (_a2 = dormerParent(all, s)) != null ? _a2 : s;
  });
  if (!mine.length) return floor.id;
  const top = Math.max(...mine.map((s) => ridgeHeight(s)));
  const under = (f) => f.rooms.some(
    (r) => r.points.length >= 3 && mine.some((s) => {
      const [cx, cz] = r.points.reduce((a, p) => [a[0] + p[0] / r.points.length, a[1] + p[1] / r.points.length], [0, 0]);
      return onSection(s, cx, cz);
    })
  );
  const riders = b.floors.filter((f) => f.elevation >= floor.elevation && f.elevation < top - 0.3 && under(f)).sort((p, q) => q.elevation - p.elevation);
  return (_c = (_b = riders[0]) == null ? void 0 : _b.id) != null ? _c : floor.id;
}
function clipHalf(poly, [a, b, c]) {
  const f = (p) => a * p[0] + b * p[1] + c;
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    const fp = f(p);
    const fq = f(q);
    if (fp >= -1e-9) out.push(p);
    if (fp >= -1e-9 !== fq >= -1e-9) {
      const t = fp / (fp - fq);
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t]);
    }
  }
  return out;
}
function planeOf(poly) {
  const p0 = poly[0];
  if (!p0) return null;
  let p1 = p0;
  for (const p of poly) if (Math.hypot(p[0] - p0[0], p[1] - p0[1]) > Math.hypot(p1[0] - p0[0], p1[1] - p0[1])) p1 = p;
  const ux = p1[0] - p0[0];
  const uz = p1[1] - p0[1];
  let p2 = p0;
  let det = 0;
  for (const p of poly) {
    const d = ux * (p[1] - p0[1]) - uz * (p[0] - p0[0]);
    if (Math.abs(d) > Math.abs(det)) {
      det = d;
      p2 = p;
    }
  }
  if (Math.abs(det) < 1e-9) return null;
  const vx = p2[0] - p0[0];
  const vz = p2[1] - p0[1];
  const dy1 = p1[2] - p0[2];
  const dy2 = p2[2] - p0[2];
  const al = (dy1 * vz - dy2 * uz) / det;
  const be = (ux * dy2 - vx * dy1) / det;
  return [al, be, p0[2] - al * p0[0] - be * p0[1]];
}
const areaOf = (p) => Math.abs((0, import_model.polygonArea)(p.map((q) => [q[0], q[1]])));
function insideOf(poly) {
  const s = (0, import_model.signedArea)(poly.map((q) => [q[0], q[1]])) >= 0 ? 1 : -1;
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (len < 1e-7) continue;
    const a = -(q[1] - p[1]) * s / len;
    const b = (q[0] - p[0]) * s / len;
    out.push([a, b, -(a * p[0] + b * p[1])]);
  }
  return out;
}
function underHalves(face, cover) {
  const pf = planeOf(face);
  const pc = planeOf(cover.poly);
  if (!pf || !pc || areaOf(cover.poly) < 1e-6) return null;
  const hs = [...insideOf(cover.poly), [pc[0] - pf[0], pc[1] - pf[1], pc[2] - pf[2] - 0.01]];
  if (Number.isFinite(cover.depth)) hs.push([pf[0] - pc[0], pf[1] - pc[1], pf[2] - pc[2] + cover.depth]);
  return hs;
}
function cutUnder(face, covers) {
  let pieces = [face];
  for (const cover of covers) {
    const next = [];
    for (const piece of pieces) {
      const hs = underHalves(piece, cover);
      let gone = hs ? piece : [];
      for (const h of hs != null ? hs : []) gone = clipHalf(gone, h);
      if (gone.length < 3 || areaOf(gone) < 1e-6) {
        next.push(piece);
        continue;
      }
      let rest = piece;
      for (const [a, b, c] of insideOf(gone)) {
        const out = clipHalf(rest, [-a, -b, -c]);
        if (out.length >= 3 && areaOf(out) > 1e-6) next.push(out);
        rest = clipHalf(rest, [a, b, c]);
        if (rest.length < 3) break;
      }
    }
    pieces = next;
  }
  return pieces;
}
function lineOutside(p, q, covers) {
  let keep = [[0, 1]];
  const at = (t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
  for (const cover of covers) {
    const pc = planeOf(cover.poly);
    if (!pc || areaOf(cover.poly) < 1e-6) continue;
    const lin = insideOf(cover.poly).map(([a, b, c]) => [a * p[0] + b * p[1] + c, a * (q[0] - p[0]) + b * (q[1] - p[1])]);
    const gap = (r) => pc[0] * r[0] + pc[1] * r[1] + pc[2] - r[2];
    const g0 = gap(p);
    const dg = gap(q) - g0;
    lin.push([g0 - 0.01, dg]);
    if (Number.isFinite(cover.depth)) lin.push([cover.depth - g0, -dg]);
    let t0 = 0;
    let t1 = 1;
    for (const [f0, df] of lin) {
      if (Math.abs(df) < 1e-12) {
        if (f0 < -1e-9) t1 = -1;
        continue;
      }
      const t = -f0 / df;
      if (df > 0) t0 = Math.max(t0, t);
      else t1 = Math.min(t1, t);
    }
    if (t1 - t0 < 1e-6) continue;
    keep = keep.flatMap(([s0, s1]) => [
      [s0, Math.min(s1, t0)],
      [Math.max(s0, t1), s1]
    ]).filter(([s0, s1]) => s1 - s0 > 1e-6);
  }
  return keep.map(([s0, s1]) => [at(s0), at(s1)]);
}
function meetLine(face, cover) {
  const pf = planeOf(face);
  const pc = planeOf(cover);
  if (!pf || !pc || areaOf(cover) < 1e-6) return null;
  let both = [...face];
  for (const h of insideOf(cover)) both = clipHalf(both, h);
  if (both.length < 3) return null;
  const d = (p) => (pc[0] - pf[0]) * p[0] + (pc[1] - pf[1]) * p[1] + (pc[2] - pf[2]);
  const pts = [];
  for (let i = 0; i < both.length; i++) {
    const p = both[i];
    const q = both[(i + 1) % both.length];
    const dp = d(p);
    const dq = d(q);
    if (dp < 0 !== dq < 0) {
      const t = dp / (dp - dq);
      pts.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t]);
    }
  }
  if (pts.length < 2) return null;
  const a = pts[0];
  const b = pts[pts.length - 1];
  return Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.05 ? [a, b] : null;
}
function sectionCovers(s, faces) {
  const fr = sectionFrame(s);
  const toPlan = (f) => f.map(([u, v, y]) => {
    const [x, z] = fr.at(u, v);
    return [x, z, y];
  });
  const out = [];
  for (const f of faces) {
    const body = clipUV(clipUV(clipUV(clipUV(f, 0, fr.u0, false), 0, fr.u1, true), 1, 0, false), 1, fr.w, true);
    if (body.length >= 3 && areaOf(body) > 1e-6) out.push({ poly: toPlan(body), depth: Infinity });
    for (const rest of cutHole(f, { u0: fr.u0, u1: fr.u1, v0: 0, v1: fr.w })) out.push({ poly: toPlan(rest), depth: ROOF_THICK });
  }
  return out;
}
function coversIn(s, covers) {
  return covers.map((c) => ({ poly: c.poly.map(([x, z, y]) => [...sectionUV(s, x, z), y]), depth: c.depth }));
}
function sectionsCut(sections, p, q) {
  const sloped = (s) => !s.open && s.shape !== "flat" && s.shape !== "parapet";
  if (p === q || !sloped(p) || !sloped(q)) return false;
  return (dormerParent(sections, p) !== q || crossAsWing(sections, p)) && (dormerParent(sections, q) !== p || crossAsWing(sections, q));
}
function turnedDormer(sections, d) {
  var _a, _b;
  const parent = dormerParent(sections, d);
  if (!parent) return false;
  const a = (((_a = d.rotation) != null ? _a : 0) - ((_b = parent.rotation) != null ? _b : 0)) % 90 + 90;
  return Math.min(a % 90, 90 - a % 90) > 0.5;
}
function crossAsWing(sections, d) {
  if (turnedDormer(sections, d)) return true;
  const parent = dormerParent(sections, d);
  if (!parent || d.open || d.shape === "flat" || d.shape === "parapet") return false;
  return sectionProfile(d).rh >= sectionProfile(parent).rh - 0.05;
}
function wingJunction(sections, s) {
  if (s.dormer || s.open || !sectionEnds(s) || sectionTurn(s) || dormerParent(sections, s)) return null;
  const fr = sectionFrame(s);
  const rh = sectionProfile(s).rh;
  const area = (x) => Math.abs((x.x1 - x.x0) * (x.z1 - x.z0));
  let best = null;
  for (const h of sections) {
    if (h === s || h.dormer || h.open || sectionTurn(h) || h.axis === s.axis || h.shape === "flat" || h.shape === "parapet" || h.shape === "pent") continue;
    const hrh = sectionProfile(h).rh;
    const higher = hrh > rh + 0.02 || Math.abs(hrh - rh) <= 0.02 && (area(h) > area(s) || area(h) === area(s) && sections.indexOf(h) < sections.indexOf(s));
    if (!higher) continue;
    const hb = polygonBoxOf(h);
    const [hu0, hu1] = s.axis === "x" ? [hb.x0, hb.x1] : [hb.z0, hb.z1];
    const [hv0, hv1] = s.axis === "x" ? [hb.z0, hb.z1] : [hb.x0, hb.x1];
    const sb = polygonBoxOf(s);
    const [sv0, sv1] = s.axis === "x" ? [sb.z0, sb.z1] : [sb.x0, sb.x1];
    if (sv0 < hv0 - 0.05 || sv1 > hv1 + 0.05) continue;
    const ridgeU = hostRidge(s, h);
    let end = null;
    if (fr.u0 < hu0 - 0.05 && fr.u1 >= hu0 - 0.05 && fr.u1 <= ridgeU + 0.05) end = 1;
    else if (fr.u1 > hu1 + 0.05 && fr.u0 <= hu1 + 0.05 && fr.u0 >= ridgeU - 0.05) end = 0;
    if (end === null) continue;
    if (!best || area(h) > area(best.host)) best = { host: h, end };
  }
  return best;
}
function hostRidge(s, h) {
  const hfr = sectionFrame(h);
  const p = hfr.at(hfr.u0, sectionProfile(h).vr);
  return s.axis === "x" ? p[0] : p[1];
}
function wingSection(s, junction) {
  const ridgeU = hostRidge(s, junction.host);
  const copy = { ...s, ...junction.end === 0 ? { end_u0: "gable" } : { end_u1: "gable" } };
  const box = polygonBoxOf(s);
  if (s.axis === "x") {
    copy.x0 = junction.end === 0 ? Math.min(box.x0, ridgeU) : box.x0;
    copy.x1 = junction.end === 1 ? Math.max(box.x1, ridgeU) : box.x1;
  } else {
    copy.z0 = junction.end === 0 ? Math.min(box.z0, ridgeU) : box.z0;
    copy.z1 = junction.end === 1 ? Math.max(box.z1, ridgeU) : box.z1;
  }
  return copy;
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  ROOF_THICK,
  activeSections,
  coversIn,
  crossAsWing,
  cutHole,
  cutUnder,
  dormerHole,
  dormerHoles,
  dormerParent,
  effectiveDormer,
  endRuns,
  floorOutline,
  headroomLines,
  lineOutside,
  meetLine,
  offsetPolygon,
  onSection,
  polygonBox,
  proposeDormer,
  ridgeHeight,
  roofRider,
  roofSectionsFromRooms,
  roofUnderAt,
  sectionAbove,
  sectionCovers,
  sectionCutsBelow,
  sectionEnds,
  sectionFloor,
  sectionFrame,
  sectionGeometry,
  sectionHeightAt,
  sectionOverhang,
  sectionPolygon,
  sectionProfile,
  sectionTurn,
  sectionUV,
  sectionsCut,
  turnPoint,
  turnSectionAbout,
  turnedDormer,
  wallTopUnder,
  wingJunction,
  wingSection
});
//# sourceMappingURL=roof-sections.js.map
