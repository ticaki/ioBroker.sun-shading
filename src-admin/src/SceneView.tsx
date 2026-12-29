import React from 'react';
import { Box } from '@mui/material';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Scene, SceneMirror } from '../../src/lib/scene';
import type { V3 } from '../../src/lib/sun';
import { zoneCorners, type Zone } from '../../src/lib/zones';
import type { Patches, ZoneResult } from './light';
import { COLORS } from './look';
import { thin } from './sampling';
import { ceilingMesh, leafMesh, panelMesh, polygonMesh, prismMesh, wallMesh } from './scene-mesh';

/** solid = as it is, glass = see-through, hidden = not drawn */
export type Shown = 'solid' | 'glass' | 'hidden';

export interface SceneShow {
    roof: Shown;
    ceilings: Shown;
    furniture: boolean;
    rays: boolean;
    /** where the sun falls onto floors and walls */
    patches: boolean;
    /** ids of the floors that are not drawn */
    hiddenFloors: string[];
}

export interface SceneViewProps {
    scene: Scene;
    zones: Zone[];
    results: Record<string, ZoneResult>;
    selected?: string;
    /** ids of the zones that bring a blind down right now */
    hotZones: Set<string>;
    /** keys of the windows whose blind comes down right now */
    hotWindows: Set<string>;
    /** where the sun falls into the house */
    patches?: Patches;
    /** keys of the windows the sun comes through */
    litWindows: Set<string>;
    /** every mirror there is; `on` = the sun is followed over it */
    mirrors: { mirror: SceneMirror; on: boolean; chosen?: boolean }[];
    /** changes when another plan is shown; changes of the same plan keep the camera */
    viewKey: string;
    /** unit vector towards the sun; undefined while it is below the horizon or unknown */
    toSun?: V3;
    show: SceneShow;
    /** the house in one dim grey, so that the light stands out */
    spotlight: boolean;
    /** doors between rooms count as open: their leaves are not drawn */
    doorsOpen: boolean;
    dark: boolean;
    height: number;
    /** shown instead of the picture if the browser cannot draw it */
    noWebgl: string;
}

/** How far away the sun stands, in radii of the house: well behind it from wherever one looks. */
const SUN_DISTANCE = 5;
/** The camera goes no further away than this, in radii of the house: the sun stays behind what it shows. */
const CAMERA_REACH = 4;
/** Most rays that are drawn from the points in the sun. */
const MAX_RAYS = 60;

type Layer = 'wall' | 'door' | 'innerDoor' | 'floor' | 'ceiling' | 'roof' | 'outdoor' | 'furniture' | 'obstacle';

function geometry(positions: number[]): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.computeVertexNormals();
    return g;
}

function material(color: string, opacity = 1): THREE.MeshLambertMaterial {
    return new THREE.MeshLambertMaterial({
        color,
        side: THREE.DoubleSide,
        transparent: opacity < 1,
        opacity,
        depthWrite: opacity >= 1,
    });
}

/** Frees what a group holds on the graphics card and empties it. */
function clear(group: THREE.Object3D): void {
    group.traverse(o => {
        const part = o as Partial<THREE.Mesh>;
        part.geometry?.dispose();
        for (const m of Array.isArray(part.material) ? part.material : part.material ? [part.material] : []) {
            (m as THREE.Material & { map?: THREE.Texture | null }).map?.dispose();
            m.dispose();
        }
    });
    group.clear();
}

/** The sun as a glowing disc with a soft halo, drawn into a picture once. */
function sunSprite(): THREE.Sprite {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const c = canvas.getContext('2d');
    if (c) {
        const glow = c.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
        glow.addColorStop(0, 'rgba(255, 253, 231, 1)');
        glow.addColorStop(0.16, 'rgba(255, 241, 150, 1)');
        glow.addColorStop(0.24, 'rgba(255, 202, 40, 0.95)');
        glow.addColorStop(0.3, 'rgba(255, 179, 0, 0.45)');
        glow.addColorStop(0.55, 'rgba(255, 193, 7, 0.16)');
        glow.addColorStop(1, 'rgba(255, 193, 7, 0)');
        c.fillStyle = glow;
        c.fillRect(0, 0, size, size);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    // behind the house it is hidden by it; nothing is hidden by the sun
    return new THREE.Sprite(
        new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, fog: false }),
    );
}

/**
 * A round arrow that points down its own y axis and has its tip where it is put.
 *
 * @param color its colour
 * @param radius radius of its shaft (m)
 */
function sunArrow(color: string, radius: number): THREE.Group {
    const [length, head] = [0.65, 0.2];
    const paint = new THREE.MeshBasicMaterial({ color });
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length - head, 12), paint);
    shaft.position.y = head + (length - head) / 2;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(radius * 2.6, head, 16), paint.clone());
    // a cone stands on its base: turned over, its point is where the arrow is put
    tip.rotation.x = Math.PI;
    tip.position.y = head / 2;
    const arrow = new THREE.Group();
    arrow.add(shaft, tip);
    return arrow;
}

/** A letter that always faces the viewer. */
function letter(text: string, color: string): THREE.Sprite {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const c = canvas.getContext('2d');
    if (c) {
        c.font = 'bold 48px sans-serif';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillStyle = color;
        c.fillText(text, 32, 34);
    }
    const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), depthTest: false }),
    );
    sprite.scale.set(1.2, 1.2, 1);
    return sprite;
}

/** The parts of the house, one mesh per kind and floor. */
function buildHouse(scene: Scene, house: THREE.Group, windows: THREE.Group, dark: boolean): void {
    const parts = new Map<string, { layer: Layer; floor?: string; color: string; positions: number[] }>();
    const add = (layer: Layer, floor: string | undefined, color: string, positions: number[]): void => {
        const key = `${layer}|${floor ?? ''}|${color}`;
        const part = parts.get(key) ?? { layer, floor, color, positions: [] };
        // not spread: a wall has more corners than a call takes arguments
        for (const v of positions) {
            part.positions.push(v);
        }
        parts.set(key, part);
    };
    for (const p of scene.prisms) {
        if (p.kind === 'wall') {
            add('wall', p.floor, dark ? COLORS.wallDark : '#f2efe9', wallMesh(p));
            for (const h of p.wall?.holes ?? []) {
                add(p.wall?.exterior ? 'door' : 'innerDoor', p.floor, COLORS.door, leafMesh(p, h));
            }
        } else if (p.kind === 'ceiling') {
            add('ceiling', p.floor, COLORS.ceiling, ceilingMesh(p));
        } else if (p.kind === 'floor') {
            add('floor', p.floor, COLORS.floor, prismMesh(p.footprint, p.y0, p.y1));
        } else if (p.kind === 'roof') {
            add('roof', undefined, COLORS.roof, prismMesh(p.footprint, p.y0, p.y1));
        } else if (p.kind === 'slab') {
            // what the user drew over his plan: shown and hidden like a ceiling, so that one can look inside
            add('ceiling', p.floor, COLORS.slab, prismMesh(p.footprint, p.y0, p.y1));
        } else if (p.kind === 'obstacle') {
            add('obstacle', p.floor, COLORS.obstacle, prismMesh(p.footprint, p.y0, p.y1));
        } else {
            const color = p.kind === 'hedge' ? COLORS.hedge : COLORS.balcony;
            add('outdoor', p.floor, color, prismMesh(p.footprint, p.y0, p.y1));
        }
    }
    for (const p of scene.panels) {
        add('roof', undefined, p.kind === 'roof' ? COLORS.roof : COLORS.gable, panelMesh(p));
    }
    for (const f of scene.furniture) {
        add('furniture', f.floor, COLORS.furniture, prismMesh(f.footprint, f.y0, f.y1));
    }
    for (const part of parts.values()) {
        if (!part.positions.length) {
            continue;
        }
        const g = geometry(part.positions);
        const mesh = new THREE.Mesh(g, material(part.color));
        mesh.userData = { layer: part.layer, floor: part.floor, color: part.color };
        house.add(mesh);
        if (part.layer === 'wall' || part.layer === 'roof') {
            const lines = new THREE.LineSegments(
                new THREE.EdgesGeometry(g, 30),
                new THREE.LineBasicMaterial({ color: dark ? '#111' : '#555', transparent: true, opacity: 0.5 }),
            );
            lines.userData = { layer: part.layer, floor: part.floor, lines: true, color: dark ? '#111' : '#555' };
            house.add(lines);
        }
    }
    for (const w of scene.windows) {
        const mesh = new THREE.Mesh(
            geometry((w.panes ?? [w.outline]).flatMap(polygonMesh)),
            material(COLORS.window, 0.35),
        );
        mesh.userData = { window: w.key, floor: w.floor, roof: w.roof };
        mesh.renderOrder = 2;
        windows.add(mesh);
    }
}

/** A simple live picture of the house with the zones, the sun and its rays. Not a viewer: it shows what is calculated. */
export default function SceneView(props: SceneViewProps): React.JSX.Element {
    const { scene, show } = props;
    const frame = React.useRef<HTMLDivElement>(null);
    const [failed, setFailed] = React.useState(false);
    const framed = React.useRef<string>(undefined);
    const three = React.useRef<{
        renderer: THREE.WebGLRenderer;
        camera: THREE.PerspectiveCamera;
        controls: OrbitControls;
        world: THREE.Scene;
        house: THREE.Group;
        windows: THREE.Group;
        sky: THREE.HemisphereLight;
        live: THREE.Group;
        sunLight: THREE.DirectionalLight;
        draw: () => void;
        centre: THREE.Vector3;
        radius: number;
    } | null>(null);

    React.useEffect(() => {
        const el = frame.current;
        if (!el) {
            return undefined;
        }
        let renderer: THREE.WebGLRenderer;
        try {
            renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
        } catch {
            setFailed(true);
            return undefined;
        }
        renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
        el.appendChild(renderer.domElement);
        const world = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 500);
        const controls = new OrbitControls(camera, renderer.domElement);
        controls.maxPolarAngle = Math.PI * 0.95;
        const [house, windows, live] = [0, 1, 2].map(() => new THREE.Group());
        world.add(house, windows, live);
        const sky = new THREE.HemisphereLight('#ffffff', '#777777', 1.6);
        world.add(sky);
        const sunLight = new THREE.DirectionalLight('#ffffff', 1.4);
        world.add(sunLight, sunLight.target);
        let pending = 0;
        const draw = (): void => {
            pending ||= requestAnimationFrame(() => {
                pending = 0;
                renderer.render(world, camera);
            });
        };
        controls.addEventListener('change', draw);
        const resize = (): void => {
            const w = el.clientWidth || 600;
            const h = el.clientHeight || 400;
            renderer.setSize(w, h);
            camera.aspect = w / h;
            camera.updateProjectionMatrix();
            draw();
        };
        const observer = new ResizeObserver(resize);
        observer.observe(el);
        three.current = {
            renderer,
            camera,
            controls,
            world,
            house,
            windows,
            sky,
            live,
            sunLight,
            draw,
            centre: new THREE.Vector3(),
            radius: 10,
        };
        resize();
        return () => {
            observer.disconnect();
            cancelAnimationFrame(pending);
            controls.dispose();
            [house, windows, live].forEach(clear);
            renderer.dispose();
            renderer.domElement.remove();
            three.current = null;
        };
    }, []);

    // the house itself: only when the plan changes
    React.useEffect(() => {
        const t = three.current;
        if (!t) {
            return;
        }
        [t.house, t.windows].forEach(clear);
        buildHouse(scene, t.house, t.windows, props.dark);
        const box = new THREE.Box3().setFromObject(t.house);
        if (box.isEmpty()) {
            box.set(new THREE.Vector3(-4, 0, -4), new THREE.Vector3(4, 2.5, 4));
        }
        box.getCenter(t.centre);
        t.radius = Math.max(3, box.getSize(new THREE.Vector3()).length() / 2);
        // the camera stays where the user put it while the same plan is drawn on
        if (framed.current !== props.viewKey) {
            framed.current = props.viewKey;
            // from the lower edge of the plan, so that left and right are as in the plan
            t.camera.position.set(
                t.centre.x + t.radius * 0.35,
                t.centre.y + t.radius * 1.1,
                t.centre.z + t.radius * 1.5,
            );
            t.camera.far = t.radius * 30;
            t.controls.maxDistance = t.radius * CAMERA_REACH;
            t.camera.updateProjectionMatrix();
            t.controls.target.copy(t.centre);
            t.controls.update();
        }
        t.draw();
    }, [scene, props.dark, props.viewKey]);

    // what is shown of it
    React.useEffect(() => {
        const t = three.current;
        if (!t) {
            return;
        }
        const hidden = new Set(show.hiddenFloors);
        const how = (layer: Layer): Shown =>
            layer === 'roof' ? show.roof : layer === 'ceiling' ? show.ceilings : 'solid';
        for (const o of t.house.children) {
            const { layer, floor, lines, color } = o.userData as {
                layer: Layer;
                floor?: string;
                lines?: boolean;
                color?: string;
            };
            const shown = how(layer);
            o.visible =
                shown !== 'hidden' &&
                !(floor !== undefined && hidden.has(floor)) &&
                (layer !== 'furniture' || show.furniture) &&
                (layer !== 'innerDoor' || !props.doorsOpen);
            const m = (o as THREE.Mesh).material as THREE.MeshLambertMaterial;
            if (color) {
                // an obstacle keeps its colour: the user put it there to see what it does to the light
                m.color.set(
                    !props.spotlight || layer === 'obstacle' ? color : lines ? COLORS.dimEdge : COLORS.dimHouse,
                );
            }
            const dim = props.spotlight ? 0.35 : 1;
            const opacity = lines
                ? shown === 'glass'
                    ? 0.25 * dim
                    : 0.5
                : layer === 'furniture'
                  ? 0.55 * dim
                  : layer === 'obstacle'
                    ? 0.8
                    : shown === 'glass'
                      ? 0.22 * dim
                      : 1;
            m.transparent = opacity < 1;
            m.opacity = opacity;
            m.depthWrite = opacity >= 1;
            m.needsUpdate = true;
        }
        for (const o of t.windows.children) {
            const { floor, roof } = o.userData as { floor?: string; roof: boolean };
            o.visible = roof ? show.roof !== 'hidden' : !(floor !== undefined && hidden.has(floor));
            // the light seen through the glass keeps its colour
            ((o as THREE.Mesh).material as THREE.Material).opacity = props.spotlight ? 0.15 : 0.35;
        }
        t.sky.intensity = props.spotlight ? 1.2 : 1.6;
        t.draw();
    }, [scene, show, props.dark, props.spotlight, props.doorsOpen]);

    // zones, sun and rays: whenever something moves
    React.useEffect(() => {
        const t = three.current;
        if (!t) {
            return;
        }
        clear(t.live);
        const hidden = new Set(show.hiddenFloors);
        const reach = t.radius * 1.4;
        // the points in the sun are drawn larger than those in the shade
        const dots: Record<'lit' | 'shaded', { at: number[]; colors: number[] }> = {
            lit: { at: [], colors: [] },
            shaded: { at: [], colors: [] },
        };
        const rays: number[] = [];
        const rayColors: number[] = [];
        const paint = (list: number[], color: string): void => {
            const c = new THREE.Color(color);
            list.push(c.r, c.g, c.b);
        };
        for (const zone of props.zones) {
            const floor = scene.floors.find(f => f.id === zone.floor);
            if (!floor || hidden.has(floor.id)) {
                continue;
            }
            const hot = props.hotZones.has(zone.id);
            const color = !zone.enabled ? COLORS.zoneOff : hot ? COLORS.zoneHot : COLORS.zone;
            const y0 = floor.elevation + Math.min(zone.bottom, zone.top);
            // a flat zone still gets something to see
            const y1 = Math.max(y0 + 0.005, floor.elevation + Math.max(zone.bottom, zone.top));
            const g = geometry(prismMesh(zoneCorners(zone), y0, y1));
            const body = new THREE.Mesh(g, material(color, zone.id === props.selected ? 0.6 : 0.4));
            // behind its own points
            body.material.polygonOffset = true;
            body.material.polygonOffsetFactor = 2;
            body.material.polygonOffsetUnits = 2;
            body.renderOrder = 3;
            t.live.add(body);
            t.live.add(
                new THREE.LineSegments(
                    new THREE.EdgesGeometry(g, 30),
                    new THREE.LineBasicMaterial({ color: zone.id === props.selected ? '#ffffff' : color }),
                ),
            );
            const result = props.results[zone.id];
            if (!result || !props.toSun) {
                continue;
            }
            for (const point of result.points) {
                const list = dots[point.lit ? 'lit' : 'shaded'];
                list.at.push(...point.p);
                paint(list.colors, !point.lit ? COLORS.shaded : point.mirror ? COLORS.litMirror : COLORS.lit);
            }
            if (!show.rays) {
                continue;
            }
            for (const point of thin(
                result.points.filter(p => p.lit),
                MAX_RAYS,
            )) {
                const from = point.at ?? point.p;
                const color2 = point.at ? COLORS.rayMirror : COLORS.ray;
                if (point.at) {
                    rays.push(...point.p, ...point.at);
                    paint(rayColors, color2);
                    paint(rayColors, color2);
                }
                rays.push(
                    ...from,
                    from[0] + props.toSun[0] * reach,
                    from[1] + props.toSun[1] * reach,
                    from[2] + props.toSun[2] * reach,
                );
                paint(rayColors, color2);
                paint(rayColors, color2);
            }
        }
        for (const [kind, size] of [
            ['shaded', 2],
            ['lit', 5],
        ] as const) {
            if (!dots[kind].at.length) {
                continue;
            }
            const g = new THREE.BufferGeometry();
            g.setAttribute('position', new THREE.Float32BufferAttribute(dots[kind].at, 3));
            g.setAttribute('color', new THREE.Float32BufferAttribute(dots[kind].colors, 3));
            const points = new THREE.Points(
                g,
                new THREE.PointsMaterial({ size, sizeAttenuation: false, vertexColors: true }),
            );
            points.renderOrder = 4;
            t.live.add(points);
        }
        if (show.patches && props.patches && props.toSun) {
            const toSun = props.toSun;
            // the light as one net over floors and walls, lifted a little towards the sun so that it lies on them
            const lay = (byFloor: Record<string, V3[][]>, color: string, opacity: number, lift: number): void => {
                const at: number[] = [];
                for (const [floor, pieces] of Object.entries(byFloor)) {
                    if (hidden.has(floor)) {
                        continue;
                    }
                    for (const piece of pieces) {
                        // a fan: every piece is drawn exactly once, nothing of one kind lies over another
                        for (let i = 1; i + 1 < piece.length; i++) {
                            for (const p of [piece[0], piece[i], piece[i + 1]]) {
                                at.push(p[0] + toSun[0] * lift, p[1] + toSun[1] * lift, p[2] + toSun[2] * lift);
                            }
                        }
                    }
                }
                if (!at.length) {
                    return;
                }
                const g = new THREE.BufferGeometry();
                g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
                const add = (how: Partial<THREE.MeshBasicMaterialParameters>): void => {
                    const patch = new THREE.Mesh(
                        g,
                        new THREE.MeshBasicMaterial({
                            color,
                            side: THREE.DoubleSide,
                            transparent: true,
                            opacity,
                            depthWrite: false,
                            ...how,
                        }),
                    );
                    patch.renderOrder = 1;
                    t.live.add(patch);
                };
                add({});
                if (props.spotlight) {
                    // what a wall or a floor hides shimmers through it
                    add({ opacity: 0.22, depthFunc: THREE.GreaterDepth });
                }
            };
            const strong = props.spotlight;
            lay(props.patches.byFloor, strong ? COLORS.patchStrong : COLORS.patch, strong ? 1 : 0.8, 0.015);
            // what a mirror throws on lies over the direct light: paler, cooler, a little less dense
            lay(
                props.patches.mirrored,
                strong ? COLORS.patchMirrorStrong : COLORS.patchMirror,
                strong ? 0.85 : 0.7,
                0.025,
            );
        }
        // a round arrow outside every opening the sun comes through, stronger where it brings a blind down
        const openings = [...scene.windows, ...scene.passages.map(p => ({ ...p, roof: false }))];
        for (const w of props.toSun ? openings : []) {
            const hot = props.hotWindows.has(w.key);
            const shown = w.roof ? show.roof !== 'hidden' : !(w.floor !== undefined && hidden.has(w.floor));
            if (!props.toSun || !shown || !(hot || props.litWindows.has(w.key)) || !w.outline.length) {
                continue;
            }
            const middle = new THREE.Vector3();
            for (const p of w.outline) {
                middle.add(new THREE.Vector3(...p));
            }
            middle.divideScalar(w.outline.length);
            const arrow = sunArrow(hot ? COLORS.windowHot : COLORS.arrow, hot ? 0.035 : 0.024);
            // it lies on the line to the sun, its tip a little before the glass
            const toSun = new THREE.Vector3(...props.toSun);
            arrow.position.copy(middle).addScaledVector(toSun, 0.1);
            arrow.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), toSun.clone().negate());
            t.live.add(arrow);
        }
        if (rays.length) {
            const g = new THREE.BufferGeometry();
            g.setAttribute('position', new THREE.Float32BufferAttribute(rays, 3));
            g.setAttribute('color', new THREE.Float32BufferAttribute(rayColors, 3));
            const lines = new THREE.LineSegments(
                g,
                // faint: the patches and the points under them stay readable
                new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.3, depthWrite: false }),
            );
            lines.renderOrder = 5;
            t.live.add(lines);
        }
        for (const { mirror: m, on, chosen } of props.mirrors) {
            if (hidden.has(m.floor)) {
                continue;
            }
            const at = (u: number, v: number, k: number): V3 => [
                m.o[0] + m.eu[0] * u + m.ev[0] * v + m.n[0] * k,
                m.o[1] + m.eu[1] * u + m.ev[1] * v + m.n[1] * k,
                m.o[2] + m.eu[2] * u + m.ev[2] * v + m.n[2] * k,
            ];
            const [u, v] = [m.w / 2, m.h / 2];
            // a little in front of the furniture or the wall it belongs to
            const pane = geometry(polygonMesh([at(-u, -v, 0.01), at(u, -v, 0.01), at(u, v, 0.01), at(-u, v, 0.01)]));
            const glass = new THREE.MeshBasicMaterial({
                color: COLORS.mirror,
                side: THREE.DoubleSide,
                transparent: true,
                opacity: on ? 0.95 : 0.3,
            });
            t.live.add(new THREE.Mesh(pane, glass));
            t.live.add(
                new THREE.LineSegments(
                    new THREE.EdgesGeometry(pane, 30),
                    new THREE.LineBasicMaterial({ color: chosen ? '#ffffff' : COLORS.mirror }),
                ),
            );
            const arrow = new THREE.ArrowHelper(
                new THREE.Vector3(...m.n),
                new THREE.Vector3(...at(0, 0, 0.01)),
                0.4,
                COLORS.mirror,
                0.14,
                0.09,
            );
            arrow.traverse(part => {
                const material = (part as THREE.Mesh).material as THREE.Material | undefined;
                if (material) {
                    material.transparent = true;
                    material.opacity = on ? 1 : 0.35;
                }
            });
            t.live.add(arrow);
        }
        // north, on the ground beside the house
        const north = (scene.north * Math.PI) / 180;
        const toNorth = new THREE.Vector3(Math.sin(north), 0, -Math.cos(north));
        const foot = new THREE.Vector3(t.centre.x, 0.05, t.centre.z).addScaledVector(toNorth, t.radius * 0.95);
        t.live.add(new THREE.ArrowHelper(toNorth, foot, t.radius * 0.25, '#d32f2f', t.radius * 0.08, t.radius * 0.05));
        const n = letter('N', '#d32f2f');
        n.position.copy(foot).addScaledVector(toNorth, t.radius * 0.33);
        n.scale.setScalar(t.radius * 0.12);
        t.live.add(n);
        if (props.toSun) {
            const dir = new THREE.Vector3(...props.toSun);
            // far behind the house: from the side of the sun it is behind the camera and hides nothing
            const at = t.centre.clone().addScaledVector(dir, t.radius * SUN_DISTANCE);
            const disc = sunSprite();
            disc.position.copy(at);
            disc.scale.setScalar(t.radius * SUN_DISTANCE * 0.3);
            disc.renderOrder = -1;
            t.live.add(disc);
            t.sunLight.position.copy(at);
            t.sunLight.intensity = props.spotlight ? 0.5 : 1.6;
        } else {
            t.sunLight.position.set(t.centre.x, t.centre.y + t.radius * 2, t.centre.z);
            t.sunLight.intensity = 0.5;
        }
        t.sunLight.target.position.copy(t.centre);
        t.draw();
    }, [
        scene,
        props.zones,
        props.results,
        props.patches,
        props.litWindows,
        props.hotWindows,
        props.selected,
        props.hotZones,
        props.toSun,
        props.mirrors,
        props.spotlight,
        show,
    ]);

    return (
        <Box
            ref={frame}
            data-testid="shading-scene"
            sx={{
                position: 'relative',
                width: '100%',
                height: props.height,
                overflow: 'hidden',
                background: props.spotlight
                    ? COLORS.dimSky
                    : props.dark
                      ? 'linear-gradient(#263238, #37474f)'
                      : 'linear-gradient(#cfe8fb, #f3f6f8)',
                '& canvas': { display: 'block' },
            }}
        >
            {failed && <Box sx={{ p: 2 }}>{props.noWebgl}</Box>}
        </Box>
    );
}
