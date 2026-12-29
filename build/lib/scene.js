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
var scene_exports = {};
__export(scene_exports, {
  DEFAULT_SCENE_OPTIONS: () => DEFAULT_SCENE_OPTIONS,
  buildScene: () => buildScene,
  panel: () => panel,
  withSections: () => withSections
});
module.exports = __toCommonJS(scene_exports);
var import_model = require("./home3d/model");
var import_doors = require("./doors");
var import_walls = require("./home3d/walls");
var import_roof_sections = require("./home3d/roof-sections");
const DEFAULT_SCENE_OPTIONS = { roofThickness: 0.25, atticCeiling: true, solidRailing: false };
const MIRROR = /mirror|spiegel/i;
const SLAB = 0.2;
const SLAB_MAX = 1;
const FLAT_SLAB = 0.25;
const CEILING = 0.05;
const TOP_STEP = 0.05;
const sub = (p, q) => [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
const cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
const unit = (p) => {
  const l = Math.hypot(p[0], p[1], p[2]) || 1;
  return [p[0] / l, p[1] / l, p[2] / l];
};
function boxOf(points) {
  let x0 = Infinity;
  let z0 = Infinity;
  let x1 = -Infinity;
  let z1 = -Infinity;
  for (const [x, z] of points) {
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    z0 = Math.min(z0, z);
    z1 = Math.max(z1, z);
  }
  return [x0, z0, x1, z1];
}
function prism(kind, id, footprint, y0, y1, floor) {
  return { kind, id, floor, footprint, y0, y1, box: boxOf(footprint) };
}
function panel(kind, id, pts3, thickness) {
  const o = pts3[0];
  let n = null;
  let eu = [1, 0, 0];
  for (let i = 1; i + 1 < pts3.length && !n; i++) {
    const c = cross(sub(pts3[i], o), sub(pts3[i + 1], o));
    if (Math.hypot(c[0], c[1], c[2]) > 1e-9) {
      n = unit(c);
      eu = unit(sub(pts3[i], o));
    }
  }
  if (!n) {
    return null;
  }
  if (n[1] < 0) {
    n = [-n[0], -n[1], -n[2]];
  }
  const ev = cross(n, eu);
  const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const p of pts3) {
    for (const k of [0, -thickness]) {
      for (let i = 0; i < 3; i++) {
        const v = p[i] + n[i] * k;
        box[i] = Math.min(box[i], v);
        box[i + 3] = Math.max(box[i + 3], v);
      }
    }
  }
  return {
    kind,
    id,
    o,
    eu,
    ev,
    n,
    pts: pts3.map((p) => [dot(sub(p, o), eu), dot(sub(p, o), ev)]),
    thickness,
    holes: [],
    box
  };
}
function inner(points) {
  const c = [
    points.reduce((s, p) => s + p[0], 0) / points.length,
    points.reduce((s, p) => s + p[1], 0) / points.length
  ];
  if ((0, import_model.pointInPolygon)(c, points)) {
    return c;
  }
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 2; j < points.length; j++) {
      const m = [(points[i][0] + points[j][0]) / 2, (points[i][1] + points[j][1]) / 2];
      if ((0, import_model.pointInPolygon)(m, points)) {
        return m;
      }
    }
  }
  return c;
}
function withSections(b) {
  const roof = b.settings.roof;
  if (roof.type === "custom") {
    return b;
  }
  const none = { ...b, settings: { ...b.settings, roof: { ...roof, type: "custom", sections: [] } } };
  const floor = b.floors.filter((f) => f.rooms.some((r) => r.points.length >= 3)).sort((p, q) => q.elevation - p.elevation)[0];
  if (!floor || roof.type !== "flat" && roof.type !== "gable") {
    return none;
  }
  const [fx0, fz0, fx1, fz1] = boxOf(floor.rooms.flatMap((r) => r.points));
  const e = b.settings.wall_exterior;
  const [x0, z0, x1, z1] = [fx0 - e, fz0 - e, fx1 + e, fz1 + e];
  const top = floor.elevation + floor.height;
  const longX = x1 - x0 >= z1 - z0;
  const alongX = roof.ridge === "short" ? !longX : longX;
  const section = {
    id: "main",
    x0,
    z0,
    x1,
    z1,
    shape: roof.type,
    axis: alongX ? "x" : "z",
    eave_a: top,
    eave_b: top,
    pitch_a: roof.pitch,
    pitch_b: roof.pitch,
    base: top,
    overhang: roof.overhang
  };
  return { ...none, settings: { ...none.settings, roof: { ...none.settings.roof, sections: [section] } } };
}
function above(profile, level) {
  const out = [];
  for (let i = 0; i < profile.length; i++) {
    const [v, y] = profile[i];
    if (y >= level) {
      out.push([v, y]);
    }
    const next = profile[i + 1];
    if (next && (y - level) * (next[1] - level) < 0) {
      const t = (level - y) / (next[1] - y);
      out.push([v + (next[0] - v) * t, level]);
    }
  }
  if (out.length < 2) {
    return [];
  }
  const first = out[0];
  const last = out[out.length - 1];
  if (last[1] > level) {
    out.push([last[0], level]);
  }
  if (first[1] > level) {
    out.unshift([first[0], level]);
  }
  return out;
}
function slopeFrames(s, ov) {
  const out = /* @__PURE__ */ new Map();
  if (s.shape === "flat" || s.shape === "parapet" || s.open) {
    return out;
  }
  const fr = (0, import_roof_sections.sectionFrame)(s);
  const pr = (0, import_roof_sections.sectionProfile)(s);
  const oa = Math.max(0, ov.a);
  const ob = Math.max(0, ov.b);
  const U0 = fr.u0 - Math.max(0, ov.u0);
  const U1 = fr.u1 + Math.max(0, ov.u1);
  const P = (u, v, y) => {
    const [x, z] = fr.at(u, v);
    return [x, y, z];
  };
  const add = (key, o, eave, ridge) => {
    out.set(key, { o, eu: unit(sub(eave, o)), es: unit(sub(ridge, o)) });
  };
  if (s.shape === "pent") {
    add(`${s.id}:a`, P(U0, -oa, pr.y(-oa)), P(U1, -oa, pr.y(-oa)), P(U0, fr.w + ob, pr.y(fr.w + ob)));
    return out;
  }
  if (pr.vr > 0.3) {
    add(`${s.id}:a`, P(U0, -oa, pr.y(-oa)), P(U1, -oa, pr.y(-oa)), P(U0, pr.vr, pr.rh));
  }
  if (fr.w - pr.vr > 0.3) {
    add(`${s.id}:b`, P(U1, fr.w + ob, pr.y(fr.w + ob)), P(U0, fr.w + ob, pr.y(fr.w + ob)), P(U1, pr.vr, pr.rh));
  }
  return out;
}
function buildRoof(b, opt, scene) {
  const roof = b.settings.roof;
  const sections = roof.sections ?? [];
  const floors = b.floors.filter((f) => f.rooms.length > 0).sort((p, q) => p.elevation - q.elevation);
  if (!floors.length) {
    return;
  }
  const usable = sections.filter((s) => Math.abs(s.x1 - s.x0) >= 0.1 && Math.abs(s.z1 - s.z0) >= 0.1);
  const plans = new Map(
    usable.map((sec) => {
      const parent = (0, import_roof_sections.dormerParent)(sections, sec);
      const junction = parent ? null : (0, import_roof_sections.wingJunction)(sections, sec);
      const drawn = parent ? (0, import_roof_sections.turnedDormer)(sections, sec) ? sec : (0, import_roof_sections.effectiveDormer)(parent, sec) : junction ? (0, import_roof_sections.wingSection)(sec, junction) : sec;
      const own = (0, import_roof_sections.sectionOverhang)(b, parent ? drawn : sec, drawn.overhang ?? roof.overhang);
      const ov = junction ? { ...own, [junction.end === 0 ? "u0" : "u1"]: 0 } : own;
      const sloped = !drawn.open && drawn.shape !== "flat" && drawn.shape !== "parapet";
      const covers = sloped ? (0, import_roof_sections.sectionCovers)(drawn, (0, import_roof_sections.sectionGeometry)(drawn, ov).faces) : [];
      return [sec, { parent, junction, drawn, ov, covers }];
    })
  );
  const frames = /* @__PURE__ */ new Map();
  for (const sec of usable) {
    for (const [key, f] of slopeFrames(sec, (0, import_roof_sections.sectionOverhang)(b, sec, sec.overhang ?? roof.overhang))) {
      frames.set(key, f);
    }
  }
  const quads = /* @__PURE__ */ new Map();
  for (const w of roof.windows ?? []) {
    const f = frames.get(w.face);
    if (!f) {
      scene.warnings.push(`roof window ${w.id}: its roof face ${w.face} is not a slope this adapter knows`);
      continue;
    }
    const at = (u, s) => [
      f.o[0] + f.eu[0] * u + f.es[0] * s,
      f.o[1] + f.eu[1] * u + f.es[1] * s,
      f.o[2] + f.eu[2] * u + f.es[2] * s
    ];
    const ww = w.w || 0.78;
    const wh = w.h || 1.18;
    const pts = [at(w.u, w.v), at(w.u + ww, w.v), at(w.u + ww, w.v + wh), at(w.u, w.v + wh)];
    const key = `roof/${w.id}`;
    const section = w.face.slice(0, w.face.lastIndexOf(":"));
    quads.set(section, [...quads.get(section) ?? [], { key, pts }]);
    const cover = w.cover && w.cover !== "none" ? w.cover : void 0;
    scene.windows.push({ key, id: w.id, name: w.name || w.id, roof: true, exterior: true, cover, outline: pts });
  }
  for (const sec of usable) {
    if (sec.open) {
      continue;
    }
    const plan = plans.get(sec);
    const drawn = plan.drawn;
    const floor = (0, import_roof_sections.sectionFloor)(b, sec) ?? floors[0];
    const attic = floor.elevation + floor.height > sec.base + 0.05 && !sec.dormer && !plan.parent;
    const fr = (0, import_roof_sections.sectionFrame)(drawn);
    const pr = (0, import_roof_sections.sectionProfile)(drawn);
    const w = fr.w;
    const P = (u, v, y) => {
      const [x, z] = fr.at(u, v);
      return [x, y, z];
    };
    const push = (kind, pts3, thickness) => {
      const p = panel(kind, sec.id, pts3, thickness);
      if (p) {
        scene.panels.push(p);
      }
      return p;
    };
    if (drawn.shape === "flat" || drawn.shape === "parapet") {
      const parapet = drawn.shape === "parapet";
      const ov = plan.ov;
      const poly = drawn.points && drawn.points.length >= 3 ? (0, import_roof_sections.sectionPolygon)(drawn, parapet ? 0 : Math.max(0, Math.min(ov.a, ov.b, ov.u0, ov.u1))) : parapet ? [fr.at(fr.u0, 0), fr.at(fr.u1, 0), fr.at(fr.u1, w), fr.at(fr.u0, w)] : [
        fr.at(fr.u0 - ov.u0, -ov.a),
        fr.at(fr.u1 + ov.u1, -ov.a),
        fr.at(fr.u1 + ov.u1, w + ov.b),
        fr.at(fr.u0 - ov.u0, w + ov.b)
      ];
      const y = drawn.eave_a;
      scene.prisms.push(prism("roof", sec.id, poly, y, y + FLAT_SLAB));
      if (parapet) {
        const outer = (0, import_model.signedArea)(poly) >= 0 ? poly : [...poly].reverse();
        const innerRing = (0, import_roof_sections.offsetPolygon)(outer, -0.2);
        for (let i = 0; i < outer.length && innerRing.length === outer.length; i++) {
          const j = (i + 1) % outer.length;
          scene.prisms.push(
            prism(
              "roof",
              sec.id,
              [outer[i], outer[j], innerRing[j], innerRing[i]],
              y + FLAT_SLAB,
              y + 0.65
            )
          );
        }
      }
      if (drawn.eave_a > drawn.base + 0.02 && !attic) {
        for (const [ua, va, ub, vb] of [
          [fr.u0, 0, fr.u1, 0],
          [fr.u1, 0, fr.u1, w],
          [fr.u1, w, fr.u0, w],
          [fr.u0, w, fr.u0, 0]
        ]) {
          push("gable", [P(ua, va, drawn.base), P(ub, vb, drawn.base), P(ub, vb, y), P(ua, va, y)], 0);
        }
      }
      continue;
    }
    const geom = (0, import_roof_sections.sectionGeometry)(drawn, plan.ov);
    let faces = geom.faces;
    const holes = sections.filter((d) => d !== sec && (0, import_roof_sections.dormerParent)(sections, d) === sec && !(0, import_roof_sections.crossAsWing)(sections, d)).flatMap((d) => (0, import_roof_sections.dormerHoles)(sec, d));
    for (const h of holes) {
      faces = faces.flatMap((f) => (0, import_roof_sections.cutHole)(f, h));
    }
    const others = usable.filter((q) => (0, import_roof_sections.sectionsCut)(sections, sec, q));
    if (others.length) {
      const covers = (0, import_roof_sections.coversIn)(
        drawn,
        others.flatMap((q) => plans.get(q).covers)
      );
      faces = faces.flatMap((f) => (0, import_roof_sections.cutUnder)(f, covers));
    }
    for (const f of faces) {
      const p = push(
        "roof",
        f.map(([u, v, y]) => P(u, v, y)),
        opt.roofThickness
      );
      if (!p) {
        continue;
      }
      for (const q of quads.get(sec.id) ?? []) {
        if (q.pts.every((c) => Math.abs(dot(sub(c, p.o), p.n)) < 0.02)) {
          p.holes.push({ key: q.key, pts: q.pts.map((c) => [dot(sub(c, p.o), p.eu), dot(sub(c, p.o), p.ev)]) });
        }
      }
    }
    let frontEnd = plan.junction ? 1 - plan.junction.end : null;
    if (plan.parent) {
      const parent = plan.parent;
      const pg = (0, import_roof_sections.sectionGeometry)(parent, { u0: 0, u1: 0, a: 0, b: 0 });
      const h = (u) => {
        const [x, z] = fr.at(u, fr.w / 2);
        const [pu, pv] = (0, import_roof_sections.sectionUV)(parent, x, z);
        return (0, import_roof_sections.sectionHeightAt)(pg, pu, pv) ?? (0, import_roof_sections.sectionProfile)(parent).y(pv);
      };
      frontEnd = h(fr.u0) <= h(fr.u1) ? 0 : 1;
    }
    const from = attic ? floor.elevation + floor.height : drawn.base;
    for (const end of [0, 1]) {
      const profile = geom.gables[end];
      if (!profile || frontEnd !== null && frontEnd !== end) {
        continue;
      }
      const poly = above(profile, from);
      const u = end === 0 ? fr.u0 : fr.u1;
      if (poly.length >= 3) {
        push(
          "gable",
          poly.map(([v, y]) => P(u, v, y)),
          0
        );
      }
    }
    if (!attic) {
      const [wu0, wu1] = plan.junction ? [(0, import_roof_sections.sectionFrame)(sec).u0, (0, import_roof_sections.sectionFrame)(sec).u1] : [fr.u0, fr.u1];
      for (const v of [0, w]) {
        const y = pr.y(v);
        if (y > drawn.base + 0.02) {
          push("gable", [P(wu0, v, drawn.base), P(wu1, v, drawn.base), P(wu1, v, y), P(wu0, v, y)], 0);
        }
      }
    }
  }
}
function buildFloor(b, floor, opt, scene) {
  const rooms = floor.rooms.filter((r) => r.points.length >= 3);
  const free = floor.walls ?? [];
  const { walls } = (0, import_walls.generateWalls)(
    rooms,
    { exterior: b.settings.wall_exterior, interior: b.settings.wall_interior },
    free
  );
  const sections = b.settings.roof.sections ?? [];
  const ceiling = floor.elevation + floor.height;
  const sloped = sections.some((s) => (0, import_roof_sections.sectionCutsBelow)(s, ceiling) && (0, import_roof_sections.sectionAbove)(s, floor.elevation));
  const roofAt = (x, z) => (0, import_roof_sections.roofUnderAt)(b, x, z, floor.elevation);
  const below = b.floors.filter((f) => f.elevation < floor.elevation && f.rooms.some((r) => r.points.length >= 3)).map((f) => floor.elevation - (f.elevation + f.height)).filter((gap) => gap > 0.02 && gap <= SLAB_MAX);
  const slab = below.length ? Math.min(...below) : SLAB;
  const shapes = /* @__PURE__ */ new Map();
  walls.forEach((wall, index) => {
    if (wall.footprint.length < 3) {
      return;
    }
    const len = Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]);
    if (len < 1e-3) {
      return;
    }
    const ax = [(wall.b[0] - wall.a[0]) / len, (wall.b[1] - wall.a[1]) / len];
    const nl = [-ax[1], ax[0]];
    const H = wall.slope ? Math.max(wall.slope.h0, wall.slope.h1) : Math.min(floor.height, wall.height ?? floor.height);
    if (H <= 0.01) {
      return;
    }
    let sMin = 0;
    let sMax = len;
    for (const p of wall.footprint) {
      const s = (p[0] - wall.a[0]) * ax[0] + (p[1] - wall.a[1]) * ax[1];
      sMin = Math.min(sMin, s);
      sMax = Math.max(sMax, s);
    }
    const cols = Math.max(2, Math.ceil((sMax - sMin) / TOP_STEP) + 1);
    const step = (sMax - sMin) / (cols - 1);
    const rows = [wall.left, (wall.left - wall.right) / 2, -wall.right];
    let y1 = -Infinity;
    const top = rows.map(
      (d) => Array.from({ length: cols }, (_, i) => {
        const s = sMin + i * step;
        const x = wall.a[0] + ax[0] * s + nl[0] * d;
        const z = wall.a[1] + ax[1] * s + nl[1] * d;
        const own = wall.slope ? Math.min(H, (0, import_walls.slopeTop)(wall.slope, x, z)) : H;
        const r = sloped ? roofAt(x, z) : null;
        const y = floor.elevation + (r === null ? own : Math.min(own, r - floor.elevation));
        y1 = Math.max(y1, y);
        return y;
      })
    );
    if (y1 <= floor.elevation + 0.01) {
      return;
    }
    const shape = { a: wall.a, ax, s0: sMin, step, rows, top, holes: [], exterior: wall.exterior };
    shapes.set(wall, shape);
    scene.prisms.push({
      // an outer wall stands on the wall of the floor below: no gap in the front of the house
      ...prism(
        "wall",
        wall.free ?? `${floor.id}/${index}`,
        wall.footprint,
        wall.exterior && !wall.free ? floor.elevation - slab : floor.elevation,
        y1,
        floor.id
      ),
      wall: shape
    });
  });
  for (const o of floor.openings) {
    const host = (0, import_walls.openingHost)(o, rooms, free);
    const hit = host ? (0, import_walls.locateOpening)(walls, o, host) : null;
    const shape = hit ? shapes.get(hit.wall) : void 0;
    if (!hit || !shape || !(o.width > 0) || !(o.height > 0)) {
      if (o.type === "window") {
        scene.warnings.push(`window ${o.id} on floor ${floor.id} sits in no wall`);
      }
      continue;
    }
    const wall = hit.wall;
    const len = Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]);
    const width = Math.min(o.width, len);
    const s0 = Math.max(0, Math.min(len - width, hit.s - width / 2));
    const style = o.type === "door" ? (0, import_model.doorStyle)(o, wall.exterior) : void 0;
    const glazed = style === "glass" || style === "sliding" && wall.exterior;
    const kind = o.type === "window" || glazed && wall.exterior ? "window" : o.type === "garage" ? "garage" : style === "passage" || glazed ? "passage" : "door";
    const key = `${floor.id}/${o.id}`;
    const y0 = floor.elevation + Math.max(0, o.sill);
    const y1 = floor.elevation + Math.max(0, o.sill) + o.height;
    const hole = { key, kind, s0, s1: s0 + width, y0, y1 };
    if (kind === "door" && style) {
      hole.leaf = (0, import_doors.doorLeaf)(o, style, { wall, room: host.room, s0, width, floor: floor.elevation, y1 });
    }
    shape.holes.push(hole);
    const glass = wall.exterior ? hole.leaf?.glass ?? [] : [];
    const open = kind === "passage" && wall.exterior;
    if (kind !== "window" && !glass.length && !open) {
      continue;
    }
    const room = rooms.find((r) => r.id === o.room_id);
    const at = (s, y, d) => [
      wall.a[0] + shape.ax[0] * s - shape.ax[1] * d,
      y,
      wall.a[1] + shape.ax[1] * s + shape.ax[0] * d
    ];
    const topAt = (s, y) => Math.min(
      y,
      shape.top[1][Math.max(0, Math.min(shape.top[1].length - 1, Math.round((s - shape.s0) / shape.step)))]
    );
    const pane = (from, to, low, high, d) => {
      const n = Math.max(1, Math.ceil((to - from) / 0.1));
      const upper = [];
      for (let i = n; i >= 0; i--) {
        const s = from + (to - from) * i / n;
        upper.push(at(s, Math.max(low, topAt(s, high)), d));
      }
      return [at(from, low, d), at(to, low, d), ...upper];
    };
    const outline = pane(s0, s0 + width, y0, y1, (wall.left - wall.right) / 2);
    if (open) {
      scene.passages.push({ key, floor: floor.id, outline });
      continue;
    }
    const leaf = hole.leaf;
    scene.windows.push({
      key,
      id: o.id,
      name: o.name || o.id,
      floor: floor.id,
      room: o.room_id,
      roomName: room?.name,
      roof: false,
      exterior: wall.exterior,
      cover: o.cover && o.cover !== "none" ? o.cover : void 0,
      outline,
      ...leaf && { panes: glass.map((g) => pane(g.s0, g.s1, g.y0, g.y1, (leaf.d0 + leaf.d1) / 2)) }
    });
  }
  for (const room of rooms) {
    scene.prisms.push(
      prism("floor", `${floor.id}/${room.id}`, room.points, floor.elevation - slab, floor.elevation, floor.id)
    );
    const y = floor.elevation + Math.min(floor.height, room.ceiling_height ?? floor.height);
    const [cx, cz] = inner(room.points);
    const roofed = roofAt(cx, cz) !== null;
    if (roofed && !opt.atticCeiling) {
      continue;
    }
    scene.prisms.push({
      ...prism("ceiling", `${floor.id}/${room.id}`, room.points, y, y + CEILING, floor.id),
      // under a slope the ceiling ends where the roof comes down to it
      under: roofed ? roofAt : void 0
    });
  }
  for (const a of floor.outdoor ?? []) {
    if (a.points.length < 3) {
      continue;
    }
    const base = floor.elevation + (a.offset ?? 0);
    if (a.type === "balcony") {
      scene.prisms.push(prism("balcony", a.id, a.points, base - 0.18, base + 0.02, floor.id));
      if (opt.solidRailing) {
        const rail = a.height && a.height > 0.3 ? a.height : 1;
        for (let i = 0; i < a.points.length; i++) {
          const p = a.points[i];
          const q = a.points[(i + 1) % a.points.length];
          if (alongRoom(rooms, p, q)) {
            continue;
          }
          const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
          const n = [-(q[1] - p[1]) / l * 0.02, (q[0] - p[0]) / l * 0.02];
          scene.prisms.push(
            prism(
              "railing",
              a.id,
              [
                [p[0] - n[0], p[1] - n[1]],
                [q[0] - n[0], q[1] - n[1]],
                [q[0] + n[0], q[1] + n[1]],
                [p[0] + n[0], p[1] + n[1]]
              ],
              base,
              base + rail,
              floor.id
            )
          );
        }
      }
    } else if (a.type === "hedge") {
      scene.prisms.push(prism("hedge", a.id, a.points, base, base + (a.height ?? 1.2), floor.id));
    }
  }
  for (const f of floor.furniture ?? []) {
    const mirror = MIRROR.test(f.type) || MIRROR.test(f.name ?? "");
    if (!(f.w > 0.05 && f.h > 0.05 && (f.d > 0.05 || mirror && f.d >= 0))) {
      continue;
    }
    const r = f.rotation * Math.PI / 180;
    const c = Math.cos(r);
    const s = Math.sin(r);
    const corners = [
      [-f.w / 2, -f.d / 2],
      [f.w / 2, -f.d / 2],
      [f.w / 2, f.d / 2],
      [-f.w / 2, f.d / 2]
    ];
    const y0 = floor.elevation + (f.mount_y ?? 0);
    scene.furniture.push({
      id: f.id,
      type: f.type,
      name: f.name || f.type,
      floor: floor.id,
      footprint: corners.map(([x, z]) => [f.x + x * c - z * s, f.z + x * s + z * c]),
      y0,
      y1: y0 + f.h
    });
    if (mirror) {
      const n = [-s, 0, c];
      scene.mirrors.push({
        key: `${floor.id}/${f.id}`,
        name: f.name || f.type,
        floor: floor.id,
        o: [f.x + n[0] * f.d / 2, y0 + f.h / 2, f.z + n[2] * f.d / 2],
        eu: [c, 0, s],
        ev: [0, 1, 0],
        n,
        w: f.w,
        h: f.h
      });
    }
  }
}
function alongRoom(rooms, p, q) {
  const mid = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  const dx = q[0] - p[0];
  const dz = q[1] - p[1];
  const len = Math.hypot(dx, dz) || 1;
  return rooms.some(
    (r) => r.points.some((a, i) => {
      const b = r.points[(i + 1) % r.points.length];
      const ex = b[0] - a[0];
      const ez = b[1] - a[1];
      const el = Math.hypot(ex, ez) || 1;
      if (Math.abs((dx * ez - dz * ex) / (len * el)) > 0.05) {
        return false;
      }
      const t = Math.max(0, Math.min(1, ((mid[0] - a[0]) * ex + (mid[1] - a[1]) * ez) / (el * el)));
      return Math.hypot(a[0] + ex * t - mid[0], a[1] + ez * t - mid[1]) < 0.4;
    })
  );
}
function buildScene(building, options = {}) {
  const opt = { ...DEFAULT_SCENE_OPTIONS, ...options };
  const b = withSections(building);
  const scene = {
    prisms: [],
    panels: [],
    windows: [],
    passages: [],
    furniture: [],
    mirrors: [],
    floors: b.floors.filter((f) => f.rooms.some((r) => r.points.length >= 3)).sort((p, q) => p.elevation - q.elevation).map((f) => ({
      id: f.id,
      name: f.name,
      elevation: f.elevation,
      height: f.height,
      rooms: f.rooms.filter((r) => r.points.length >= 3)
    })),
    north: b.settings.north,
    warnings: []
  };
  for (const floor of b.floors) {
    buildFloor(b, floor, opt, scene);
  }
  buildRoof(b, opt, scene);
  return scene;
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  DEFAULT_SCENE_OPTIONS,
  buildScene,
  panel,
  withSections
});
//# sourceMappingURL=scene.js.map
