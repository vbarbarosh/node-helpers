const assert = require('assert');
const child_process = require('child_process');
const fs = require('fs');
const fs_path_resolve = require('./fs_path_resolve');
const fs_read_utf8 = require('./fs_read_utf8');
const fs_readdir = require('./fs_readdir');
const fs_tempdir = require('./fs_tempdir');
const fs_write = require('./fs_write');
const fs_write_atomic = require('./fs_write_atomic');
const util = require('util');

describe('fs_write_atomic', function () {
    it('should create and replace a file, and leave nothing beside it', async function () {
        await fs_tempdir(async function (d) {
            const file = fs_path_resolve(d, 'data.txt');
            await fs_write_atomic(file, 'first');
            await fs_write_atomic(file, Buffer.from('second'));
            assert.strictEqual(await fs_read_utf8(file), 'second');
            assert.deepStrictEqual(await fs_readdir(d), ['data.txt']);
        });
    });
    it('should show the old content until the new one is whole', async function () {
        await fs_tempdir(async function (d) {
            const file = fs_path_resolve(d, 'data.txt');
            await fs_write(file, 'the old text');
            await fs_write_atomic(file, parts());
            assert.strictEqual(await fs_read_utf8(file), 'the new text');

            async function *parts() {
                yield 'the new';
                assert.strictEqual(await fs_read_utf8(file), 'the old text');
                yield ' text';
            }
        });
    });
    it('should keep the old content when the disk is full', async function () {
        await fs_tempdir(async function (d) {
            const file = fs_path_resolve(d, 'data.txt');
            await fs_write(file, 'the old text');
            // `ulimit -f` fails a write past its size the way a full disk does
            const script = `
                process.on('SIGXFSZ', function () {});
                require(${JSON.stringify(require.resolve('./fs_write_atomic'))})(${JSON.stringify(file)}, 'x'.repeat(100000)).catch(e => console.log(e.code));
            `;
            const exec_file = util.promisify(child_process.execFile);
            // Under coverage node writes a report as it exits, past the limit too, and would be killed for it
            const {stdout} = await exec_file('sh', ['-c', 'unset NODE_V8_COVERAGE; ulimit -f 8; exec "$0" -e "$1"', process.execPath, script]);
            assert.strictEqual(stdout.trim(), 'EFBIG');
            assert.strictEqual(await fs_read_utf8(file), 'the old text');
            assert.deepStrictEqual(await fs_readdir(d), ['data.txt']);
        });
    });
    it('should keep the permissions and write through a symlink', async function () {
        await fs_tempdir(async function (d) {
            const file = fs_path_resolve(d, 'data.txt');
            const link = fs_path_resolve(d, 'link');
            await fs_write(file, 'first');
            await fs.promises.symlink('data.txt', link);
            // The second is more than the umask leaves to a new file
            for (const mode of [0o600, 0o666]) {
                await fs.promises.chmod(file, mode);
                await fs_write_atomic(link, `second ${mode}`);
                assert.strictEqual(await fs_read_utf8(file), `second ${mode}`);
                assert.strictEqual((await fs.promises.stat(file)).mode & 0o777, mode);
                assert.ok((await fs.promises.lstat(link)).isSymbolicLink());
            }
        });
    });
    it('should keep a private file private while it is written', async function () {
        await fs_tempdir(async function (d) {
            let mode = null;

            const file = fs_path_resolve(d, 'token.txt');
            await fs_write(file, 'old token', {mode: 0o600});
            await fs_write_atomic(file, parts());
            assert.strictEqual(await fs_read_utf8(file), 'new token');
            assert.strictEqual(mode, 0o600);

            async function *parts() {
                yield 'new ';
                const temp_file = (await fs_readdir(d)).find(v => v.endsWith('.tmp'));
                mode = (await fs.promises.stat(fs_path_resolve(d, temp_file))).mode & 0o777;
                yield 'token';
            }
        });
    });
    it('should give a new file the mode asked for', async function () {
        await fs_tempdir(async function (d) {
            const file = fs_path_resolve(d, 'token.txt');
            await fs_write_atomic(file, 'token', {mode: 0o600});
            assert.strictEqual((await fs.promises.stat(file)).mode & 0o777, 0o600);
        });
    });
    it('should reject when there is no such directory', async function () {
        await fs_tempdir(async function (d) {
            await assert.rejects(fs_write_atomic(fs_path_resolve(d, 'none/data.txt'), 'x'), {code: 'ENOENT'});
        });
    });
});
