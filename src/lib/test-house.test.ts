/**
 * Made-up houses in the format of home3d for the tests: north is up in the plan, so the wall at the bottom of a
 * room (edge 2 of a room drawn clockwise from its upper left corner) looks south.
 */

type Json = Record<string, unknown>;

export const SQUARE: [number, number][] = [
    [0, 0],
    [4, 0],
    [4, 4],
    [0, 4],
];

/** A window in the middle of the south wall of the room "a": 1 m wide, from 1 m to 2 m above the floor. */
export const SOUTH_WINDOW = {
    id: 'w1',
    room_id: 'a',
    edge: 2,
    offset: 2,
    width: 1,
    type: 'window',
    sill: 1,
    height: 1,
};

/**
 * A project file of home3d with one plan.
 *
 * @param floors its floors
 * @param settings what differs from a house without roof and with north up
 */
export function projectFile(floors: Json[], settings: Json = {}): Json {
    return {
        version: 2,
        plans: {
            main: {
                id: 'main',
                name: 'Test',
                building: {
                    version: 1,
                    settings: { wall_exterior: 0.3, wall_interior: 0.1, north: 0, roof: { type: 'none' }, ...settings },
                    floors,
                },
            },
        },
    };
}

/**
 * One floor at the ground with the square room "a".
 *
 * @param extra openings, furniture, further rooms …
 */
export function groundFloor(extra: Json = {}): Json {
    return {
        id: 'eg',
        name: 'Ground floor',
        elevation: 0,
        height: 2.5,
        rooms: [{ id: 'a', name: 'Room', points: SQUARE }],
        openings: [SOUTH_WINDOW],
        furniture: [],
        outdoor: [],
        ...extra,
    };
}
