/** Pure helpers for the project file of home3d as the admin delivers it. */

/**
 * The content of a json file, however the socket hands it over: as text, as bytes or already read.
 *
 * @param file what readFile returned
 * @returns the content
 * @throws {SyntaxError} if it is no json
 */
export function parsePlanFile(file: unknown): unknown {
    let text: string;
    if (typeof file === 'string') {
        text = file;
    } else if (file instanceof ArrayBuffer) {
        text = new TextDecoder().decode(new Uint8Array(file));
    } else if (ArrayBuffer.isView(file)) {
        text = new TextDecoder().decode(file);
    } else if (isNodeBuffer(file)) {
        text = new TextDecoder().decode(Uint8Array.from(file.data));
    } else if (typeof file === 'object' && file !== null) {
        return file;
    } else {
        throw new SyntaxError('empty file');
    }
    text = text.replace(/^\uFEFF/, '').trim();
    if (!text) {
        throw new SyntaxError('empty file');
    }
    return JSON.parse(text);
}

function isNodeBuffer(v: unknown): v is { type: 'Buffer'; data: number[] } {
    return (
        typeof v === 'object' &&
        v !== null &&
        (v as { type?: unknown }).type === 'Buffer' &&
        Array.isArray((v as { data?: unknown }).data)
    );
}

/** The folders that can be projects, from a listing of the files of an instance. */
export function folderNames(entries: readonly { file?: unknown; isDir?: unknown }[]): string[] {
    return entries
        .filter(e => e.isDir === true && typeof e.file === 'string' && e.file && !e.file.startsWith('.'))
        .map(e => String(e.file))
        .sort((a, b) => a.localeCompare(b));
}

/** "home3d.0" from "system.adapter.home3d.0"; undefined for anything else. */
export function instanceName(id: unknown): string | undefined {
    const m = typeof id === 'string' ? /^system\.adapter\.(home3d\.\d+)$/.exec(id) : null;
    return m ? m[1] : undefined;
}
