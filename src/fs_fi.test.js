const assert = require('assert');
const events = require('events');
const fs = require('fs');
const fs_fi = require('./fs_fi');
const fs_list = require('./fs_list');
const fs_path_resolve = require('./fs_path_resolve');
const fs_tempdir = require('./fs_tempdir');
const fs_write = require('./fs_write');
const shell_spawn = require('./shell_spawn');
const wait_while = require('./wait_while');

describe('fs_fi', function () {
    it('should describe a regular file', async function () {
        await fs_tempdir(async function (d) {
            const file = fs_path_resolve(d, 'data.txt');
            await fs_write(file, 'hello');
            const fi = await fs_fi(file);
            assert.strictEqual(fi.pathname, file);
            assert.strictEqual(fi.basename, 'data.txt');
            assert.deepStrictEqual(fi.flags, ['is_file']);
        });
    });
    it('should describe a symlink and its target', async function () {
        await fs_tempdir(async function (d) {
            const file = fs_path_resolve(d, 'data.txt');
            const link = fs_path_resolve(d, 'link');
            await fs_write(file, 'hello');
            await fs.promises.symlink('data.txt', link);
            const fi = await fs_fi(link);
            assert.deepStrictEqual(fi.flags, ['is_symbolic_link']);
            assert.strictEqual(fi.target, 'data.txt');
            assert.strictEqual(fi.target_fi.pathname, file);
            assert.deepStrictEqual(fi.target_fi.flags, ['is_file']);
        });
    });
    it('should describe a broken symlink instead of throwing', async function () {
        await fs_tempdir(async function (d) {
            const link = fs_path_resolve(d, 'broken');
            await fs.promises.symlink('/nonexistent-target-xyz', link);
            const fi = await fs_fi(link);
            assert.deepStrictEqual(fi.flags, ['is_symbolic_link']);
            assert.strictEqual(fi.target, '/nonexistent-target-xyz');
            assert.strictEqual(fi.target_fi, null);
        });
    });
    it('should describe a link that may not be read, without its target', async function () {
        // A process of another user: its link is there, but only for that user
        const link = '/proc/1/exe';
        const error = await fs.promises.readlink(link).catch(e => e);
        if (error.code !== 'EACCES') {
            this.skip();
        }
        const fi = await fs_fi(link);
        assert.deepStrictEqual(fi.flags, ['is_symbolic_link']);
        assert.strictEqual(fi.target, null);
        assert.strictEqual(fi.target_fi, null);
    });
    it('should describe the links of a process that has ended, and leave none out', async function () {
        if (!fs.existsSync('/proc/self/stat')) {
            this.skip();
        }

        // The parent becomes `sleep`, which never asks for the result of the child
        const proc = shell_spawn(['sh', '-c', `sh -c 'until grep -q sleep "/proc/$PPID/comm"; do sleep 0.01; done' & echo $!; exec sleep 10`]);
        try {
            const dir = `/proc/${Number(await events.once(proc.stdout, 'data'))}`;
            await wait_while(() => !fs.readFileSync(`${dir}/stat`, 'latin1').includes(') Z '));
            await assert.rejects(fs.promises.readlink(`${dir}/exe`), {code: 'ENOENT'});
            const fi = await fs_fi(`${dir}/exe`);
            assert.deepStrictEqual([fi.flags, fi.target, fi.target_fi], [['is_symbolic_link'], null, null]);
            assert.deepStrictEqual((await fs_list(dir)).map(v => v.basename), fs.readdirSync(dir));
        }
        finally {
            proc.kill();
        }
    });
});
