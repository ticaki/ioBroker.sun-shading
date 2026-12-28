/**
 * Which states of other adapters the settings use and where: the answer to the message `getStateUsages`, with which
 * admin shows in its objects where a state is used. Pure logic, so the running adapter and the collector that
 * answers for a stopped instance say the same.
 */

import { readSettings } from './settings';

/** The message `getStateUsages` as far as it is read here. */
export type UsagesRequest = { ids?: string[]; lang?: string };

/** One place where a state is used; the fields are those of `ioBroker.StateUsage`. */
export type Usage = {
    id: string;
    access: ('read' | 'write' | 'trigger')[];
    where: string[];
    objectId: string;
    link: string;
    active: boolean;
};

export type UsagesAnswer = { version: 1; usages: Usage[]; error?: string };

/** The words of the places as the settings name them: [tab of the blinds, sensors, writing, reading]. */
const WORDS: Record<string, [string, string, string, string]> = {
    en: ['Blinds', 'Sensors', 'move', 'current position'],
    de: ['Rollläden', 'Sensoren', 'fahren', 'aktuelle Position'],
    ru: ['Рольставни', 'Датчики', 'управление', 'текущее положение'],
    pt: ['Estores', 'Sensores', 'mover', 'posição atual'],
    nl: ['Rolluiken', 'Sensoren', 'bewegen', 'huidige positie'],
    fr: ['Volets', 'Capteurs', 'déplacer', 'position actuelle'],
    it: ['Tapparelle', 'Sensori', 'muovere', 'posizione attuale'],
    es: ['Persianas', 'Sensores', 'mover', 'posición actual'],
    pl: ['Rolety', 'Czujniki', 'sterowanie', 'bieżąca pozycja'],
    uk: ['Ролети', 'Датчики', 'керування', 'поточне положення'],
    'zh-cn': ['卷帘', '传感器', '移动', '当前位置'],
};

/**
 * Where the settings of an instance use states of other adapters: the blinds of the windows and the sensors.
 *
 * @param instance the instance, e.g. "sun-shading.0"
 * @param native the settings as they are stored
 * @param request what is asked for
 * @param names names of the windows by their key, as far as the plan is known; without one the key is shown
 */
export function stateUsages(
    instance: string,
    native: unknown,
    request: UsagesRequest = {},
    names: ReadonlyMap<string, string> = new Map(),
): UsagesAnswer {
    const settings = readSettings(native);
    const [blinds, sensors, move, position] = WORDS[request.lang ?? 'en'] ?? WORDS.en;
    const wanted = Array.isArray(request.ids) ? new Set(request.ids) : undefined;
    const objectId = `system.adapter.${instance}`;
    const link = `#tab-instances/config/${objectId}`;
    const usages: Usage[] = [];
    const add = (id: string, access: Usage['access'], where: string[], active: boolean): void => {
        if (!wanted || wanted.has(id)) {
            usages.push({ id, access, where, objectId, link, active });
        }
    };

    for (const [key, w] of Object.entries(settings.windows)) {
        const name = names.get(key) || key;
        // without a state to write to no blind is moved, and then nothing is read either
        const active = w.enabled && !!w.setId;
        const separate = !!w.actualId && w.actualId !== w.setId;
        if (w.setId) {
            add(w.setId, separate ? ['write'] : ['read', 'write'], [blinds, name, move], active);
        }
        if (separate) {
            add(w.actualId, ['read'], [blinds, name, position], active);
        }
    }
    for (const sensor of settings.sensors) {
        add(sensor.id, ['read'], [sensors, sensor.name || sensor.id], sensor.enabled);
    }
    return { version: 1, usages };
}

/**
 * The names of the windows of a plan as the adapter names their states: room and window.
 *
 * @param windows the windows of the house
 */
export function windowNames(windows: readonly { key: string; name: string; roomName?: string }[]): Map<string, string> {
    return new Map(windows.map(w => [w.key, [w.roomName, w.name].filter(Boolean).join(': ')]));
}
