import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { folderNames, instanceName, parsePlanFile } from './plan-file.ts';

void describe('project file of home3d', () => {
    const content = { plans: { main: {} } };
    const text = JSON.stringify(content);
    void it('is read from text, bytes and a buffer that went through json', () => {
        assert.deepEqual(parsePlanFile(text), content);
        assert.deepEqual(parsePlanFile(`\uFEFF${text}\n`), content);
        const bytes = new TextEncoder().encode(text);
        assert.deepEqual(parsePlanFile(bytes), content);
        assert.deepEqual(parsePlanFile(bytes.buffer), content);
        assert.deepEqual(parsePlanFile({ type: 'Buffer', data: [...bytes] }), content);
        assert.deepEqual(parsePlanFile(content), content);
    });
    void it('fails for what is no json', () => {
        assert.throws(() => parsePlanFile(''), SyntaxError);
        assert.throws(() => parsePlanFile('<html>'), SyntaxError);
        assert.throws(() => parsePlanFile(undefined), SyntaxError);
    });
    void it('folders and instances', () => {
        assert.deepEqual(
            folderNames([
                { file: 'b', isDir: true },
                { file: 'x.json', isDir: false },
                { file: 'a', isDir: true },
                { file: '.tmp', isDir: true },
            ]),
            ['a', 'b'],
        );
        assert.equal(instanceName('system.adapter.home3d.1'), 'home3d.1');
        assert.equal(instanceName('system.adapter.home3d-x.1'), undefined);
        assert.equal(instanceName(undefined), undefined);
    });
});
