const Promise = require('bluebird');
const assert = require('assert');
const pid_exists = require('./pid_exists');
const shell_spawn = require('./shell_spawn');
const stream = require('stream/consumers');
const wait_while = require('./wait_while');

describe('shell_spawn', function () {
    describe('Happy Path', function () {
        it('basic', async function () {
            await shell_spawn(['true']).promise().timeout(1000);
        });
        it('init + promise', async function () {
            const proc = await shell_spawn(['true']).init();
            await proc.promise().timeout(1000);
        });
    });
    it('🏎️ race condition: proc.promise is called after process was terminated', async function () {
        const proc = shell_spawn(['true']);
        // Poll instead of a fixed delay: on a loaded machine even `true`
        // may need more than a few milliseconds to exit and be reaped.
        await wait_while(() => proc.exitCode === null);
        assert(!pid_exists(proc.pid));
        await proc.promise().timeout(1000);
    });
    it('should throw when init fails', async function () {
        await assert.rejects(shell_spawn(['ggg111']).init(), /^Error: spawn ggg111 ENOENT$/);
    });
    it('should not leak an unhandled rejection when only init() is awaited', async function () {
        const unhandled = [];
        const listener = e => unhandled.push(e);
        process.on('unhandledRejection', listener);
        try {
            await assert.rejects(shell_spawn(['ggg111']).init(), /ENOENT/);
            await Promise.delay(100);
            assert.deepStrictEqual(unhandled, []);
        }
        finally {
            process.off('unhandledRejection', listener);
        }
    });
    it('should not leak an unhandled rejection when only promise() is awaited', async function () {
        const unhandled = [];
        const listener = e => unhandled.push(e);
        process.on('unhandledRejection', listener);
        try {
            await assert.rejects(shell_spawn(['ggg111']).promise(), /ENOENT/);
            await Promise.delay(100);
            assert.deepStrictEqual(unhandled, []);
        }
        finally {
            process.off('unhandledRejection', listener);
        }
    });
    it('should throw when process exists with non zero code', async function () {
        const proc = await shell_spawn(['false']).init();
        await assert.rejects(proc.promise().timeout(1000), /^Error: Process terminated with code 1 and signal null$/);
    });
    describe('a program that prints more than a pipe holds', function () {
        const args = ['head', '-c', '1000000', '/dev/zero'];
        it('should wait until its output is read, and lose nothing', async function () {
            const proc = shell_spawn(args);
            await assert.rejects(proc.promise().timeout(200), Promise.TimeoutError);
            const [output] = await Promise.all([stream.buffer(proc.stdout), proc.promise().timeout(1000)]);
            assert.strictEqual(output.length, 1000000);
        });
        it('should end when its output is thrown away', async function () {
            await shell_spawn(args, {stdio: 'ignore'}).promise().timeout(1000);
        });
    });
    describe('a program that prints less than a pipe holds', function () {
        const args = ['sh', '-c', 'echo hello; echo oops >&2'];
        it('should give its output to who reads from the start', async function () {
            const proc = shell_spawn(args);
            const [stdout, stderr] = await Promise.all([stream.text(proc.stdout), stream.text(proc.stderr), proc.promise().timeout(1000)]);
            assert.deepStrictEqual([stdout, stderr], ['hello\n', 'oops\n']);
        });

        // What Node does, and shell_spawn.md warns of
        it('should have nothing left for who comes after its end', async function () {
            const proc = shell_spawn(args);
            await proc.promise().timeout(1000);
            assert.deepStrictEqual([await stream.text(proc.stdout), await stream.text(proc.stderr)], ['', '']);
        });
    });
    it('should end a program that reads its input when the input ends', async function () {
        const proc = shell_spawn(['cat']);
        await assert.rejects(proc.promise().timeout(200), Promise.TimeoutError);
        proc.stdin.end();
        await proc.promise().timeout(1000);
    });
});
