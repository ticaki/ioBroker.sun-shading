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
var trace_exports = {};
__export(trace_exports, {
  landing: () => landing,
  mirrored: () => mirrored,
  spansOver: () => spansOver,
  trace: () => trace,
  traceMirror: () => traceMirror
});
module.exports = __toCommonJS(trace_exports);
var import_model = require("./home3d/model");
const START = 1e-4;
const WALL_STEP = 0.01;
const WALL_CHECKS = 96;
function spansOver(poly, ox, oz, dx, dz) {
  if (Math.abs(dx) < 1e-12 && Math.abs(dz) < 1e-12) {
    return (0, import_model.pointInPolygon)([ox, oz], poly) ? [[START, Infinity]] : [];
  }
  const ts = [];
  for (let i = 0; i < poly.length; i++) {
    const [px, pz] = poly[i];
    const [qx, qz] = poly[(i + 1) % poly.length];
    const ex = qx - px;
    const ez = qz - pz;
    const den = dx * ez - dz * ex;
    if (Math.abs(den) < 1e-12) {
      continue;
    }
    const k = ((px - ox) * dz - (pz - oz) * dx) / den;
    if (k < 0 || k >= 1) {
      continue;
    }
    ts.push(((px - ox) * ez - (pz - oz) * ex) / den);
  }
  ts.sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i + 1 < ts.length; i += 2) {
    if (ts[i + 1] > START) {
      out.push([Math.max(START, ts[i]), ts[i + 1]]);
    }
  }
  return out;
}
function wallTop(w, s, d) {
  const cols = w.top[0].length;
  const c = Math.max(0, Math.min(cols - 1, (s - w.s0) / w.step));
  const i = Math.min(cols - 2, Math.floor(c));
  const f = c - i;
  const at = (row) => w.top[row][i] * (1 - f) + w.top[row][i + 1] * f;
  const [d0, d1, d2] = w.rows;
  if (d >= d1) {
    const k2 = d0 - d1 > 1e-9 ? Math.min(1, (d - d1) / (d0 - d1)) : 0;
    return at(1) * (1 - k2) + at(0) * k2;
  }
  const k = d1 - d2 > 1e-9 ? Math.min(1, (d1 - d) / (d1 - d2)) : 0;
  return at(1) * (1 - k) + at(2) * k;
}
function wallStops(w, o, d, t0, t1, opt, through) {
  const n = Math.min(WALL_CHECKS, Math.max(3, Math.ceil((t1 - t0) / WALL_STEP) + 1));
  for (let i = 0; i < n; i++) {
    const t = t0 + (t1 - t0) * i / (n - 1);
    const x = o[0] + d[0] * t - w.a[0];
    const y = o[1] + d[1] * t;
    const z = o[2] + d[2] * t - w.a[1];
    const s = x * w.ax[0] + z * w.ax[1];
    const across = -x * w.ax[1] + z * w.ax[0];
    if (y >= wallTop(w, s, across)) {
      continue;
    }
    let open = false;
    for (const h of w.holes) {
      if (s < h.s0 || s > h.s1 || y < h.y0 || y > h.y1) {
        continue;
      }
      if (h.kind === "window") {
        through.add(h.key);
        open = true;
      } else if (h.kind === "passage" || h.kind === "door" && opt.doorsOpen && !w.exterior) {
        open = true;
      } else if (h.leaf) {
        const { d0, d1, glass } = h.leaf;
        if (across < d0 || across > d1) {
          open = true;
        } else if (glass.some((g) => s >= g.s0 && s <= g.s1 && y >= g.y0 && y <= g.y1)) {
          open = true;
          if (w.exterior) {
            through.add(h.key);
          }
        }
      }
      break;
    }
    if (!open) {
      return t;
    }
  }
  return -1;
}
function prismStops(p, o, d, opt, through, reach) {
  const [bx0, bz0, bx1, bz1] = p.box;
  let lo = START;
  let hi = reach;
  for (const [c, e, b0, b1] of [
    [o[0], d[0], bx0, bx1],
    [o[1], d[1], p.y0, p.y1],
    [o[2], d[2], bz0, bz1]
  ]) {
    if (Math.abs(e) < 1e-12) {
      if (c < b0 || c > b1) {
        return -1;
      }
      continue;
    }
    const ta = (b0 - c) / e;
    const tb = (b1 - c) / e;
    lo = Math.max(lo, Math.min(ta, tb));
    hi = Math.min(hi, Math.max(ta, tb));
    if (hi < lo) {
      return -1;
    }
  }
  for (const [a, b] of spansOver(p.footprint, o[0], o[2], d[0], d[2])) {
    const t0 = Math.max(a, lo);
    const t1 = Math.min(b, hi);
    if (!(t1 - t0 > 1e-9)) {
      continue;
    }
    if (p.wall) {
      const at = wallStops(p.wall, o, d, t0, t1, opt, through);
      if (at >= 0) {
        return at;
      }
      continue;
    }
    if (p.under) {
      const t = (t0 + t1) / 2;
      const r = p.under(o[0] + d[0] * t, o[2] + d[2] * t);
      if (r !== null && r < p.y0 - 0.01) {
        continue;
      }
    }
    return t0;
  }
  return -1;
}
function panelStops(p, o, d, through, reach) {
  const [x0, y0, z0, x1, y1, z1] = p.box;
  let lo = START;
  let hi = reach;
  for (const [c, e, b0, b1] of [
    [o[0], d[0], x0, x1],
    [o[1], d[1], y0, y1],
    [o[2], d[2], z0, z1]
  ]) {
    if (Math.abs(e) < 1e-12) {
      if (c < b0 - 1e-6 || c > b1 + 1e-6) {
        return -1;
      }
      continue;
    }
    const ta = (b0 - c) / e;
    const tb = (b1 - c) / e;
    lo = Math.max(lo, Math.min(ta, tb) - 1e-6);
    hi = Math.min(hi, Math.max(ta, tb) + 1e-6);
    if (hi < lo) {
      return -1;
    }
  }
  const den = d[0] * p.n[0] + d[1] * p.n[1] + d[2] * p.n[2];
  if (Math.abs(den) < 1e-9) {
    return -1;
  }
  const top = ((p.o[0] - o[0]) * p.n[0] + (p.o[1] - o[1]) * p.n[1] + (p.o[2] - o[2]) * p.n[2]) / den;
  const faces = p.thickness > 0 ? [top, top - p.thickness / den].sort((x, y) => x - y) : [top];
  const at = (t) => {
    const q = [o[0] + d[0] * t - p.o[0], o[1] + d[1] * t - p.o[1], o[2] + d[2] * t - p.o[2]];
    return [q[0] * p.eu[0] + q[1] * p.eu[1] + q[2] * p.eu[2], q[0] * p.ev[0] + q[1] * p.ev[1] + q[2] * p.ev[2]];
  };
  let hole = null;
  let entered = 0;
  for (const t of faces) {
    if (t >= reach) {
      continue;
    }
    const uv = at(t);
    const h = (0, import_model.pointInPolygon)(uv, p.pts) ? p.holes.find((x) => (0, import_model.pointInPolygon)(uv, x.pts)) : void 0;
    if (t <= START) {
      if (t > -1e-6 && h) {
        hole = h;
        entered = t;
      }
      continue;
    }
    if (h && (hole === null || hole === h)) {
      hole = h;
      entered = t;
      continue;
    }
    if (!h && !(0, import_model.pointInPolygon)(uv, p.pts) && hole === null) {
      continue;
    }
    if (hole === null) {
      return t;
    }
    let lo2 = entered;
    let hi2 = t;
    for (let i = 0; i < 24; i++) {
      const mid = (lo2 + hi2) / 2;
      if ((0, import_model.pointInPolygon)(at(mid), hole.pts)) {
        lo2 = mid;
      } else {
        hi2 = mid;
      }
    }
    return Math.max(hi2, START * 2);
  }
  if (hole !== null) {
    through.add(hole.key);
  }
  return -1;
}
function trace(scene, origin, toSun, options, reach = Infinity) {
  const through = /* @__PURE__ */ new Set();
  for (const p of scene.prisms) {
    if (prismStops(p, origin, toSun, options, through, reach) >= 0) {
      return { blocked: true, by: { kind: p.kind, id: p.id }, through: [] };
    }
  }
  for (const p of scene.panels) {
    if (panelStops(p, origin, toSun, through, reach) >= 0) {
      return { blocked: true, by: { kind: p.kind, id: p.id }, through: [] };
    }
  }
  return { blocked: false, through: [...through] };
}
function landing(scene, origin, direction, options) {
  const through = /* @__PURE__ */ new Set();
  let nearest = Infinity;
  for (const p of scene.prisms) {
    const at = prismStops(p, origin, direction, options, through, nearest);
    if (at >= 0 && at < nearest) {
      nearest = at;
    }
  }
  for (const p of scene.panels) {
    const at = panelStops(p, origin, direction, through, nearest);
    if (at >= 0 && at < nearest) {
      nearest = at;
    }
  }
  return nearest;
}
function mirrored(mirror, toSun) {
  const k = 2 * (toSun[0] * mirror.n[0] + toSun[1] * mirror.n[1] + toSun[2] * mirror.n[2]);
  return [toSun[0] - k * mirror.n[0], toSun[1] - k * mirror.n[1], toSun[2] - k * mirror.n[2]];
}
function traceMirror(scene, origin, toSun, mirror, options) {
  const n = mirror.n;
  if (toSun[0] * n[0] + toSun[1] * n[1] + toSun[2] * n[2] <= 1e-6) {
    return null;
  }
  const d = mirrored(mirror, toSun);
  const den = d[0] * n[0] + d[1] * n[1] + d[2] * n[2];
  const t = ((mirror.o[0] - origin[0]) * n[0] + (mirror.o[1] - origin[1]) * n[1] + (mirror.o[2] - origin[2]) * n[2]) / den;
  if (!(t > START)) {
    return null;
  }
  const at = [origin[0] + d[0] * t, origin[1] + d[1] * t, origin[2] + d[2] * t];
  const q = [at[0] - mirror.o[0], at[1] - mirror.o[1], at[2] - mirror.o[2]];
  const u = q[0] * mirror.eu[0] + q[1] * mirror.eu[1] + q[2] * mirror.eu[2];
  const v = q[0] * mirror.ev[0] + q[1] * mirror.ev[1] + q[2] * mirror.ev[2];
  if (Math.abs(u) > mirror.w / 2 || Math.abs(v) > mirror.h / 2) {
    return null;
  }
  const first = trace(scene, origin, d, options, t);
  if (first.blocked) {
    return null;
  }
  const second = trace(scene, [at[0] + n[0] * 1e-3, at[1] + n[1] * 1e-3, at[2] + n[2] * 1e-3], toSun, options);
  if (second.blocked) {
    return null;
  }
  return { mirror: mirror.key, at, through: [.../* @__PURE__ */ new Set([...first.through, ...second.through])] };
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  landing,
  mirrored,
  spansOver,
  trace,
  traceMirror
});
//# sourceMappingURL=trace.js.map
