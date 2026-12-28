/*
 * Answers `getStateUsages` for an instance that does not run (`common.stateUsagesCollector`). The js-controller
 * starts this file as a process of its own; it has no database and asks the js-controller through the IPC channel.
 */

import { buildOwnScene } from './lib/own-plan';
import { readBuilding } from './lib/plan-read';
import { buildScene } from './lib/scene';
import { readSettings } from './lib/settings';
import { stateUsages, windowNames, type UsagesAnswer, type UsagesRequest } from './lib/usages';

type Reply = { type?: string; id?: number; result?: unknown; error?: string };

let lastId = 0;
const waiting = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();

process.on('message', (msg: Reply) => {
    const call = msg?.type === 'reply' && msg.id !== undefined ? waiting.get(msg.id) : undefined;
    if (call) {
        waiting.delete(msg.id!);
        if (msg.error) {
            call.reject(new Error(msg.error));
        } else {
            call.resolve(msg.result);
        }
    }
});

function call<T>(method: string, ...args: unknown[]): Promise<T> {
    return new Promise<T>((resolve, reject) => {
        const id = ++lastId;
        waiting.set(id, { resolve, reject });
        process.send?.({ type: 'call', id, method, args });
    });
}

/**
 * The names of the windows of the plan; none if the plan cannot be read, the answer then shows their keys.
 *
 * @param native the settings as they are stored
 */
async function names(native: unknown): Promise<Map<string, string>> {
    try {
        const { source, ownPlan } = readSettings(native);
        if (source.kind === 'own') {
            return windowNames(buildOwnScene(ownPlan).windows);
        }
        const { file } = await call<{ file: string | Uint8Array | null }>(
            'readFile',
            source.instance,
            `${source.project}/data.json`,
        );
        const text = typeof file === 'string' ? file : Buffer.from(file ?? []).toString();
        return windowNames(buildScene(readBuilding(JSON.parse(text), source.plan)).windows);
    } catch {
        return new Map();
    }
}

async function collect(): Promise<UsagesAnswer> {
    const request = await call<UsagesRequest & { instance: string }>('getRequest');
    const object = await call<{ native?: unknown } | null>('getObject', `system.adapter.${request.instance}`);
    return stateUsages(request.instance, object?.native, request, await names(object?.native));
}

collect().then(
    result => process.send?.({ type: 'result', result }),
    (e: Error) => process.send?.({ type: 'result', result: { version: 1, usages: [], error: e.message } }),
);
