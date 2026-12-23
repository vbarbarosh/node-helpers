const assert = require('assert');
const fs = require('fs');
const fs_path_join = require('./fs_path_join');
const fs_tempdir = require('./fs_tempdir');
const ignore_enoent = require('./ignore_enoent');

describe('ignore_enoent', function () {
    it('should take a missing file for no failure', async function () {
        await fs_tempdir(async function (d) {
            assert.strictEqual(await fs.promises.unlink(fs_path_join(d, 'none')).catch(ignore_enoent), undefined);
        });
    });
    it('should let any other error go on', async function () {
        await fs_tempdir(async function (d) {
            await assert.rejects(fs.promises.readFile(d).catch(ignore_enoent), {code: 'EISDIR'});
        });
        const error = new Error('hello');
        await assert.rejects(Promise.reject(error).catch(ignore_enoent), error);
        assert.throws(() => ignore_enoent(Object.assign(new Error('no path'), {code: 'EACCES'})), {code: 'EACCES'});
        assert.strictEqual(ignore_enoent(Object.assign(new Error('no path'), {code: 'ENOENT'})), undefined);
    });
    it('should let an error go on as it is when its path is no text', async function () {
        for (const path of [['a', 0], Buffer.from('a'), 7, null]) {
            const error = Object.assign(new Error('boom'), {code: 'EACCES', path});
            await assert.rejects(Promise.reject(error).catch(ignore_enoent), v => v === error);
            assert.strictEqual(ignore_enoent(Object.assign(new Error('boom'), {code: 'ENOENT', path})), undefined);
        }
        await assert.rejects(Promise.reject(null).catch(ignore_enoent), v => v === null);
    });
    it('should let a missing file go on when its name is not UTF-8', async function () {
        await fs_tempdir(async function (d) {
            await assert.rejects(fs.promises.lstat(fs_path_join(d, 'caf\uFFFD')).catch(ignore_enoent), {code: 'ENOENT'});
        });
    });
    it('should take a missing file for no failure in a folder with U+FFFD in its name', async function () {
        await fs_tempdir(async function (d) {
            const dir = fs_path_join(d, 'caf\uFFFD');
            await fs.promises.mkdir(dir);
            assert.strictEqual(await fs.promises.lstat(fs_path_join(dir, 'none')).catch(ignore_enoent), undefined);
        });
    });
});
