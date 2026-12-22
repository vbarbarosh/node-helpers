const assert = require('assert');
const fs = require('fs');
const fs_mkdirp = require('./fs_mkdirp');
const fs_move_excl = require('./fs_move_excl');
const fs_path_resolve = require('./fs_path_resolve');
const fs_read_utf8 = require('./fs_read_utf8');
const fs_readdir = require('./fs_readdir');
const fs_rename = require('./fs_rename');
const fs_tempdir = require('./fs_tempdir');
const fs_write = require('./fs_write');

describe('fs_move_excl', function () {
    const link = fs.promises.link;

    afterEach(function () {
        fs.promises.link = link;
    });

    for (const has_links of [true, false]) {
        describe(has_links ? 'with hard links' : 'without hard links', function () {
            beforeEach(function () {
                if (!has_links) {
                    fs.promises.link = async function () {
                        throw Object.assign(new Error('not supported'), {code: 'EPERM'});
                    };
                }
            });

            it('should move the file', async function () {
                await fs_tempdir(async function (d) {
                    await fs_write(fs_path_resolve(d, 'src'), 'content');
                    await fs_move_excl(fs_path_resolve(d, 'src'), fs_path_resolve(d, 'dest'));
                    assert.deepStrictEqual(await fs_readdir(d), ['dest']);
                    assert.strictEqual(await fs_read_utf8(fs_path_resolve(d, 'dest')), 'content');
                });
            });

            it('should leave both files alone when the name is taken', async function () {
                await fs_tempdir(async function (d) {
                    await fs_write(fs_path_resolve(d, 'src'), 'content');
                    await fs_write(fs_path_resolve(d, 'dest'), 'first');
                    await assert.rejects(fs_move_excl(fs_path_resolve(d, 'src'), fs_path_resolve(d, 'dest')), {code: 'EEXIST'});
                    assert.strictEqual(await fs_read_utf8(fs_path_resolve(d, 'dest')), 'first');
                    assert.strictEqual(await fs_read_utf8(fs_path_resolve(d, 'src')), 'content');
                });
            });

            it('should let one of many moves to one name through', async function () {
                await fs_tempdir(async function (d) {
                    const files = Array.from({length: 24}, (_, i) => fs_path_resolve(d, `src-${i}`));
                    await Promise.all(files.map(v => fs_write(v, v)));
                    const done = await Promise.allSettled(files.map(v => fs_move_excl(v, fs_path_resolve(d, 'dest'))));
                    const moved = done.findIndex(v => v.status === 'fulfilled');
                    assert.strictEqual(done.filter(v => v.reason?.code === 'EEXIST').length, 23);
                    assert.strictEqual(await fs_read_utf8(fs_path_resolve(d, 'dest')), files[moved]);
                    assert.strictEqual((await fs_readdir(d)).length, 24);
                });
            });
        });
    }

    it('should reject with ENOENT when there is no such file', async function () {
        await fs_tempdir(async function (d) {
            await assert.rejects(fs_move_excl(fs_path_resolve(d, 'none'), fs_path_resolve(d, 'dest')), {code: 'ENOENT'});
            assert.deepStrictEqual(await fs_readdir(d), []);
        });
    });

    it('should leave alone a file that took the name before the copy', async function () {
        await fs_tempdir(async function (d) {
            const src = fs_path_resolve(d, 'src');
            const dest = fs_path_resolve(d, 'dest');
            await fs_write(src, 'content');
            // One file moved twice: the other move ends between the link and the copy of this one
            fs.promises.link = async function () {
                await fs_rename(src, dest);
                throw Object.assign(new Error('another volume'), {code: 'EXDEV'});
            };
            await assert.rejects(fs_move_excl(src, dest), {code: 'ENOENT'});
            assert.strictEqual(await fs_read_utf8(dest), 'content');
        });
    });

    it('should reject a directory and leave nothing at the name', async function () {
        await fs_tempdir(async function (d) {
            await fs_mkdirp(fs_path_resolve(d, 'src'));
            await assert.rejects(fs_move_excl(fs_path_resolve(d, 'src'), fs_path_resolve(d, 'dest')));
            assert.deepStrictEqual(await fs_readdir(d), ['src']);
        });
    });
});
