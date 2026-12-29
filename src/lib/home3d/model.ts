/**
 * The part of the plan format of ioBroker.home3d that this adapter reads. The names and meanings are those of
 * home3d (src-www/src/model.ts, MIT); the format is internal to home3d and may change, so everything read from a
 * file is checked in ../plan-read.ts before it gets one of these types.
 */

export type Vec2 = [number, number];

export type WallHeight = number | null | (number | null)[];

export interface Room {
    id: string;
    name: string;
    area_id?: string | null;
    /** corners in the plan: x to the right, z downwards */
    points: Vec2[];
    outdoor?: boolean;
    /** height of the wall on each edge; null = full floor height, 0 = no wall */
    wall_heights?: WallHeight[];
    /** height of the wall at the start and the end of each edge */
    wall_slopes?: ([number, number] | null)[];
    ceiling_height?: number | null;
    wall_thickness?: (number | null)[];
    wall_splits?: (number[] | null)[];
}

export type OpeningType = 'door' | 'window' | 'garage';

export interface Opening {
    id: string;
    room_id: string;
    /** room edge the opening sits on (points[edge] -> points[edge + 1]); 0 in a free wall */
    edge: number;
    /** distance of the middle of the opening from points[edge] (m) */
    offset: number;
    /** free wall the opening sits in */
    wall?: string | null;
    width: number;
    type: OpeningType;
    /** height of the bottom above the floor */
    sill: number;
    height: number;
    /** hinge as seen from the room; with two leaves the side of the main leaf */
    hinge?: 'left' | 'right';
    leaves?: 1 | 2;
    /** a door swings into its room or to the other side: its leaf sits at that face of the wall */
    swing?: 'in' | 'out';
    style?: string | null;
    /** one sidelight: on the side of the hinge instead of opposite to it */
    sidelight_hinge?: boolean;
    /** width of the sidelights (m); null = automatic; with two, the second is the right one */
    sidelight_width?: number | null;
    sidelight_width2?: number | null;
    /** entity of the blind; "none" = none */
    cover?: string | null;
    name?: string | null;
}

export type DoorStyle =
    | 'interior'
    | 'front'
    | 'front_glass'
    | 'sidelight'
    | 'sidelights'
    | 'glass'
    | 'sliding'
    | 'passage';

export interface FreeWall {
    id: string;
    a: Vec2;
    b: Vec2;
    thickness?: number | null;
    height?: number | null;
    slope?: [number, number] | null;
}

export interface Furniture {
    id: string;
    type: string;
    name?: string | null;
    x: number;
    z: number;
    rotation: number;
    w: number;
    d: number;
    h: number;
    mount_y?: number | null;
}

export interface OutdoorArea {
    id: string;
    type: string;
    name?: string | null;
    points: Vec2[];
    height?: number | null;
    offset?: number | null;
    open?: boolean;
}

export interface Floor {
    id: string;
    name: string;
    /** height of its ground above the ground floor (m) */
    elevation: number;
    height: number;
    rooms: Room[];
    openings: Opening[];
    furniture: Furniture[];
    outdoor: OutdoorArea[];
    walls?: FreeWall[];
}

export type RoofShape = 'gable' | 'hip' | 'halfhip' | 'pyramid' | 'mansard' | 'pent' | 'flat' | 'parapet';
export type RoofEnd = 'gable' | 'hip' | 'halfhip';

export interface RoofSection {
    id: string;
    x0: number;
    z0: number;
    x1: number;
    z1: number;
    shape: RoofShape;
    axis: 'x' | 'z';
    eave_a: number;
    eave_b: number;
    pitch_a: number;
    pitch_b: number;
    base: number;
    overhang?: number | null;
    overhang_sides?: (number | null)[] | null;
    flip?: boolean;
    points?: Vec2[] | null;
    dormer?: boolean;
    open?: boolean;
    end_u0?: RoofEnd | null;
    end_u1?: RoofEnd | null;
    rotation?: number | null;
    pivot?: Vec2 | null;
}

export interface RoofWindow {
    id: string;
    /** "<section id>:a" or ":b" */
    face: string;
    /** from the lower left corner of the face: along the eave and up the slope (m) */
    u: number;
    v: number;
    w?: number | null;
    h?: number | null;
    cover?: string | null;
    name?: string | null;
}

export interface RoofSettings {
    type: 'none' | 'flat' | 'gable' | 'custom';
    pitch: number;
    overhang: number;
    ridge?: 'long' | 'short' | null;
    sections?: RoofSection[];
    windows?: RoofWindow[];
}

export interface BuildingSettings {
    wall_exterior: number;
    wall_interior: number;
    /** direction of north in the plan, degrees clockwise from "up" */
    north: number;
    roof: RoofSettings;
}

export interface Building {
    floors: Floor[];
    settings: BuildingSettings;
}

const DOOR_STYLES: readonly string[] = [
    'interior',
    'front',
    'front_glass',
    'sidelight',
    'sidelights',
    'glass',
    'sliding',
    'passage',
] satisfies DoorStyle[];

/**
 * The look a door is drawn with: its own, or the automatic one for its wall.
 *
 * @param o the door
 * @param exterior it sits in an outer wall
 */
export function doorStyle(o: Pick<Opening, 'style'>, exterior: boolean): DoorStyle {
    return o.style && DOOR_STYLES.includes(o.style) ? (o.style as DoorStyle) : exterior ? 'front' : 'interior';
}

/**
 * Where the fixed glass beside the leaf of a front door sits along the opening (0 … W), and the span of the leaf.
 *
 * @param W width of the opening (m)
 * @param style the look of the door
 * @param hingeAtStart the leaf hangs at the start of the opening
 * @param o the door
 */
export function sidelightLayout(
    W: number,
    style: DoorStyle,
    hingeAtStart: boolean,
    o: Pick<Opening, 'sidelight_hinge' | 'sidelight_width' | 'sidelight_width2'>,
): { panels: Vec2[]; x0: number; x1: number } | null {
    if (style !== 'sidelight' && style !== 'sidelights') {
        return null;
    }
    const both = style === 'sidelights';
    const total = W - 0.04;
    const autoLeaf = Math.min(1.05, Math.max(0.6, total - (both ? 0.6 : 0.3)));
    const autoSide = (total - autoLeaf) / (both ? 2 : 1);
    let s1 = Math.max(0.1, o.sidelight_width ?? autoSide);
    let s2 = both ? Math.max(0.1, o.sidelight_width2 ?? o.sidelight_width ?? autoSide) : 0;
    const room = total - 0.5;
    if (s1 + s2 > room) {
        const k = Math.max(0, room) / (s1 + s2);
        s1 *= k;
        s2 *= k;
    }
    if (both) {
        return {
            panels: [
                [0.02, 0.02 + s1],
                [W - 0.02 - s2, W - 0.02],
            ],
            x0: 0.02 + s1,
            x1: W - 0.02 - s2,
        };
    }
    const atStart = hingeAtStart ? !!o.sidelight_hinge : !o.sidelight_hinge;
    return atStart
        ? { panels: [[0.02, 0.02 + s1]], x0: 0.02 + s1, x1: W - 0.02 }
        : { panels: [[W - 0.02 - s1, W - 0.02]], x0: 0.02, x1: W - 0.02 - s1 };
}

export function signedArea(points: readonly Vec2[]): number {
    let a = 0;
    for (let i = 0; i < points.length; i++) {
        const [x0, z0] = points[i];
        const [x1, z1] = points[(i + 1) % points.length];
        a += x0 * z1 - x1 * z0;
    }
    return a / 2;
}

export function polygonArea(points: readonly Vec2[]): number {
    return Math.abs(signedArea(points));
}

export function pointInPolygon(p: Vec2, points: readonly Vec2[]): boolean {
    let inside = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        const [xi, zi] = points[i];
        const [xj, zj] = points[j];
        if (zi > p[1] !== zj > p[1] && p[0] < ((xj - xi) * (p[1] - zi)) / (zj - zi) + xi) {
            inside = !inside;
        }
    }
    return inside;
}
