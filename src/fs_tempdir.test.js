const assert = require('assert');
const events = require('events');
const fs = require('fs');
const fs_tempdir = require('./fs_tempdir');
const shell_spawn = require('./shell_spawn');
const stream = require('stream/consumers');
const timers = require('timers/promises');

describe('fs_tempdir', function () {
    it('should resolve with the fn result and remove the directory', async function () {
        let dir;
        const result = await fs_tempdir(async function (d) {
            dir = d;
            assert.ok(fs.existsSync(d));
            return 'result1';
        });
        assert.strictEqual(result, 'result1');
        assert.ok(!fs.existsSync(dir));
    });
    it('should remove the directory when fn throws', async function () {
        let dir;
        await assert.rejects(fs_tempdir(async function (d) {
            dir = d;
            throw new Error('boom');
        }), /boom/);
        assert.ok(!fs.existsSync(dir));
    });
    it('should throw the error of fn when the directory cannot be removed either', async function () {
        if (is_root()) {
            this.skip();
        }
        const boom = new Error('boom');
        await assert.rejects(fs_tempdir_unremovable(() => Promise.reject(boom)), v => v === boom);
    });
    it('should resolve with the fn result when the directory cannot be removed', async function () {
        if (is_root()) {
            this.skip();
        }
        assert.strictEqual(await fs_tempdir_unremovable(() => 'result1'), 'result1');
    });
    it('should share a single SIGINT listener across concurrent calls', async function () {
        const before = process.listenerCount('SIGINT');
        const seen = [];
        await Promise.all(Array.from({length: 15}, () => fs_tempdir(async function () {
            seen.push(process.listenerCount('SIGINT'));
        })));
        assert.deepStrictEqual(Array.from(new Set(seen)), [before + 1]);
        assert.strictEqual(process.listenerCount('SIGINT'), before);
    });
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
        it(`should leave ${signal} to a program that listens to it itself`, async function () {
            let calls = 0;
            process.on(signal, listener);
            try {
                await fs_tempdir(async function (d) {
                    process.kill(process.pid, signal);
                    await timers.setTimeout(100);
                    assert.strictEqual(calls, 1);
                    assert.ok(fs.existsSync(d));
                });
            }
            finally {
                process.removeListener(signal, listener);
            }

            function listener() {
                ++calls;
            }
        });
        it(`should leave ${signal} to a program that begins to listen during the call`, async function () {
            let calls = 0;
            try {
                await fs_tempdir(async function (d) {
                    process.on(signal, listener);
                    process.kill(process.pid, signal);
                    await timers.setTimeout(100);
                    assert.strictEqual(calls, 1);
                    assert.ok(fs.existsSync(d));
                });
            }
            finally {
                process.removeListener(signal, listener);
            }

            function listener() {
                ++calls;
            }
        });
    }
    it('should leave the directory to a SIGINT listener for as long as it needs it', async function () {
        this.timeout(20000);
        const code = `
            const fs = require('fs');
            const fs_tempdir = require('./fs_tempdir');
            const timers = require('timers/promises');

            let dir;
            process.once('SIGINT', async function () {
                await timers.setTimeout(300);
                await fs.promises.copyFile(dir + '/report.txt', process.argv[1]);
                process.exit();
            });
            fs_tempdir(async function (d) {
                dir = d;
                fs.writeFileSync(d + '/report.txt', 'half done');
                process.kill(process.pid, 'SIGINT');
                await timers.setTimeout(10000);
            });
        `;

        // After process.exit() its directory is left behind, and goes with this one
        await fs_tempdir(async function (d) {
            const env = {...process.env, TMPDIR: d};
            const proc = shell_spawn([process.execPath, '-e', code, `${d}/saved.txt`], {cwd: __dirname, env});
            assert.deepStrictEqual(await events.once(proc, 'exit'), [0, null]);
            assert.strictEqual(fs.readFileSync(`${d}/saved.txt`, 'utf8'), 'half done');
        });
    });
    for (const when of ['before', 'during']) {
        it(`should let a package that begins to listen ${when} the call end the program`, async function () {
            this.timeout(20000);
            const code = `
                const fs_tempdir = require('./fs_tempdir');
                const timers = require('timers/promises');

                if ('${when}' === 'before') {
                    process.on('SIGINT', tidy);
                }
                fs_tempdir(async function () {
                    if ('${when}' === 'during') {
                        process.on('SIGINT', tidy);
                    }
                    process.kill(process.pid, 'SIGINT');
                    await timers.setTimeout(10000);
                });

                // As the package signal-exit does
                function tidy() {
                    if (process.listenerCount('SIGINT') === 1) {
                        process.removeListener('SIGINT', tidy);
                        process.kill(process.pid, 'SIGINT');
                    }
                }
            `;

            // Its directory is left behind, and goes with this one
            await fs_tempdir(async function (d) {
                const env = {...process.env, TMPDIR: d};
                const proc = shell_spawn([process.execPath, '-e', code], {cwd: __dirname, env});
                assert.deepStrictEqual(await events.once(proc, 'exit'), [null, 'SIGINT']);
            });
        });
    }
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
        it(`should remove the directory in one go when ${signal} ends the program`, async function () {
            // The limit only ends a test that hangs: a busy computer may need seconds to start a program
            this.timeout(20000);
            const code = `
                const fs = require('fs');
                const fs_tempdir = require('./fs_tempdir');
                const timers = require('timers/promises');

                fs_tempdir(async function (d) {
                    for (let i = 0; i < 200; ++i) {
                        fs.writeFileSync(d + '/' + i, '');
                    }
                    console.log(d);
                    for (let i = 0; (i < 20000) && (fs.readdirSync(d).length === 200); ++i) {
                        await timers.setTimeout(1);
                    }
                    console.log('The job went on without its files');
                });
            `;
            const proc = shell_spawn([process.execPath, '-e', code], {cwd: __dirname});
            const output = stream.text(proc.stdout);
            const [line] = await events.once(proc.stdout, 'data');
            proc.kill(signal);
            assert.deepStrictEqual(await events.once(proc, 'exit'), [null, signal]);
            assert.strictEqual(await output, String(line));
            assert.strictEqual(fs.existsSync(String(line).trim()), false);
        });
    }
});

async function fs_tempdir_unremovable(fn)
{
    let dir;
    try {
        return await fs_tempdir(async function (d) {
            dir = d;
            fs.mkdirSync(`${d}/readonly`);
            fs.writeFileSync(`${d}/readonly/stays.txt`, '');
            fs.chmodSync(`${d}/readonly`, 0o555);
            return fn();
        });
    }
    finally {
        fs.chmodSync(`${dir}/readonly`, 0o755);
        fs.rmSync(dir, {recursive: true});
    }
}

// Permissions do not stop root
function is_root()
{
    return process.getuid?.() === 0;
}
