/**
 * The leaf of a door that is shut, with the glass in it and beside it, where home3d draws it (viewer/openings.ts of
 * home3d, MIT): the sun shines through the glass only. Pure logic without adapter dependencies.
 */

import type { DoorStyle, Opening, Room, Vec2 } from './home3d/model';
import { sidelightLayout } from './home3d/model';
import type { Wall } from './home3d/walls';

/** A pane in the frame of the wall: along it and in height above the ground floor. */
export type GlassPane = { s0: number; s1: number; y0: number; y1: number };

/** What stands in the opening of a door: as thick as the leaf, not as the wall. */
export type DoorLeaf = {
    /** its two faces: distance from the line of the wall to the left, d0 < d1 */
    d0: number;
    d1: number;
    glass: GlassPane[];
};

export type DoorPlace = {
    wall: Pick<Wall, 'a' | 'b' | 'left' | 'right' | 'exterior' | 'free' | 'roomLeft'>;
    /** the room the door belongs to; for a wall standing on its own the one of openingHost */
    room: Pick<Room, 'id' | 'points'>;
    /** start of the opening along the wall and its width */
    s0: number;
    width: number;
    /** height of the floor and of the top of the opening above the ground floor */
    floor: number;
    y1: number;
};

const FRONT: readonly DoorStyle[] = ['front', 'front_glass', 'sidelight', 'sidelights'];
/** Panes smaller than this are none (m). */
const LEAST = 0.01;

/**
 * The leaf of a door.
 *
 * @param o the door
 * @param style the look it is drawn with
 * @param at where it sits
 */
export function doorLeaf(o: Opening, style: DoorStyle, at: DoorPlace): DoorLeaf {
    const { wall, width: W } = at;
    const len = Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]) || 1;
    const ax: Vec2 = [(wall.b[0] - wall.a[0]) / len, (wall.b[1] - wall.a[1]) / len];
    // the side of the room, as home3d finds it: an outer wall has its room on the left
    const [p, q] = at.room.points;
    const roomLeft = wall.free
        ? ax[0] * (q[0] - p[0]) + ax[1] * (q[1] - p[1]) > 0
        : wall.exterior || wall.roomLeft === o.room_id;
    const side = roomLeft ? 1 : -1;
    const toRoom: Vec2 = [-ax[1] * side, ax[0] * side];
    const startIsLeft = ax[0] * toRoom[1] - ax[1] * toRoom[0] > 0;
    const hingeAtStart = (o.hinge !== 'right') === startIsLeft;
    // flush with the face it swings towards
    const thick = FRONT.includes(style) ? 0.06 : 0.04;
    const faceRoom = roomLeft ? wall.left : wall.right;
    const faceOut = roomLeft ? wall.right : wall.left;
    const [n0, n1] = o.swing === 'out' ? [-faceOut, -faceOut + thick] : [faceRoom - thick, faceRoom];
    const [d0, d1] = roomLeft ? [n0, n1] : [-n1, -n0];

    const top = at.y1 - at.floor;
    const glass: GlassPane[] = [];
    const add = (x0: number, x1: number, y0: number, y1: number): void => {
        if (x1 - x0 > LEAST && y1 - y0 > LEAST) {
            glass.push({ s0: at.s0 + x0, s1: at.s0 + x1, y0: at.floor + y0, y1: at.floor + y1 });
        }
    };
    if (style === 'front_glass') {
        // a pane in the upper part of every leaf
        const [x0, x1] = [0.02, W - 0.02];
        const lw = o.leaves === 2 ? (x1 - x0) / 2 - 0.004 : x1 - x0;
        add(x0 + 0.12, x0 + lw - 0.12, top * 0.55, top - 0.18);
        if (o.leaves === 2) {
            add(x1 - lw + 0.12, x1 - 0.12, top * 0.55, top - 0.18);
        }
    }
    for (const [x0, x1] of sidelightLayout(W, style, hingeAtStart, o)?.panels ?? []) {
        // fixed glass in a frame of its own
        add(x0 + 0.06, x1 - 0.06, 0.12, top - 0.02);
    }
    return { d0, d1, glass };
}
