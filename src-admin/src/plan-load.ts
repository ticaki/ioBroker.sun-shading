/** Finds and reads the project files of home3d over the socket of the admin. */

import { folderNames, instanceName, parsePlanFile } from './plan-file';

/** The part of the admin socket that is used here. */
export interface PlanSocket {
    getAdapterInstances(adapter?: string, update?: boolean): Promise<{ _id: string }[]>;
    readDir(namespace: string | null, path: string): Promise<{ file: string; isDir: boolean }[]>;
    fileExists(adapter: string, filename: string): Promise<boolean>;
    readFile(namespace: string | null, fileName: string, base64?: boolean): Promise<unknown>;
    getObject(id: string): Promise<{ common?: { unit?: unknown } } | null | undefined>;
    getState(id: string): Promise<{ val: unknown } | null | undefined>;
}

export const PLAN_FILE = 'data.json';

/** Thrown with the key of a text that explains what went wrong. */
export class LoadError extends Error {
    constructor(
        public readonly key: string,
        public readonly detail = '',
    ) {
        super(key);
    }
}

/** The instances of home3d, e.g. ["home3d.0"]. */
export async function listInstances(socket: PlanSocket): Promise<string[]> {
    const instances = await socket.getAdapterInstances('home3d');
    return instances.flatMap(i => instanceName(i._id) ?? []).sort();
}

/** The projects of an instance: its folders that hold a project file. */
export async function listProjects(socket: PlanSocket, instance: string): Promise<string[]> {
    let entries: { file: string; isDir: boolean }[];
    try {
        entries = await socket.readDir(instance, '');
    } catch {
        return [];
    }
    const found = await Promise.all(
        folderNames(entries).map(async folder =>
            (await socket.fileExists(instance, `${folder}/${PLAN_FILE}`).catch(() => false)) ? folder : undefined,
        ),
    );
    return found.filter(f => f !== undefined);
}

const cache = new Map<string, Promise<unknown>>();

/**
 * The content of the project file. Read once per project, so that all tabs show the same.
 *
 * @param socket socket of the admin
 * @param instance e.g. "home3d.0"
 * @param project folder of the project
 * @param fresh read it again
 * @throws {LoadError} if the file is missing or no json
 */
export function loadPlanFile(socket: PlanSocket, instance: string, project: string, fresh = false): Promise<unknown> {
    const key = `${instance}/${project}`;
    if (fresh) {
        cache.delete(key);
    }
    let pending = cache.get(key);
    if (!pending) {
        pending = readPlanFile(socket, instance, project);
        cache.set(key, pending);
        pending.catch(() => cache.delete(key));
    }
    return pending;
}

async function readPlanFile(socket: PlanSocket, instance: string, project: string): Promise<unknown> {
    const name = `${project}/${PLAN_FILE}`;
    let answer: unknown;
    try {
        answer = await socket.readFile(instance, name);
    } catch (e) {
        throw new LoadError('errNoFile', `${instance}/${name}: ${String(e)}`);
    }
    // the socket answers with { file, mimeType }
    const file = typeof answer === 'object' && answer !== null && 'file' in answer ? answer.file : answer;
    try {
        return parsePlanFile(file);
    } catch (e) {
        throw new LoadError('errNoJson', `${instance}/${name}: ${String(e)}`);
    }
}
