const assert = require('assert');
const events = require('events');
const pid_exists = require('./pid_exists');
const pid_stat = require('./pid_stat');
const shell_spawn = require('./shell_spawn');
const wait_while = require('./wait_while');

describe('pid_exists', function () {
    it('should return true for a running process and false after it exits', async function () {
        const proc = await shell_spawn(['sleep', '1m']).init();
        assert.strictEqual(pid_exists(proc.pid), true);
        process.kill(proc.pid, 'SIGKILL');
        await wait_while(() => pid_exists(proc.pid));
        assert.strictEqual(pid_exists(proc.pid), false);
    });
    it('should return false for a zombie, though it still takes signals', async function () {
        if (!pid_stat(process.pid)) {
            this.skip(); // a system without /proc
        }
        const proc = shell_spawn([`${__dirname}/pid_exists.d/zombie.sh`]);
        try {
            const pid = Number(await events.once(proc.stdout, 'data'));
            await wait_while(() => !pid_stat(pid).zombie);
            assert.strictEqual(process.kill(pid, 0), true);
            assert.strictEqual(pid_exists(pid), false);
        }
        finally {
            proc.kill();
        }
    });
    it('should return true when the first thread alone has ended', async function () {
        if (!pid_stat(process.pid)) {
            this.skip(); // a system without /proc
        }
        const proc = shell_spawn(['python3', `${__dirname}/pid_exists.d/first-thread-ends.py`]);
        try {
            await proc.init();
        }
        catch {
            this.skip(); // a system without Python
        }
        try {
            await wait_while(() => pid_stat(proc.pid).state !== 'Z');
            assert.strictEqual(pid_exists(proc.pid), true);
        }
        finally {
            proc.kill('SIGKILL');
        }
    });
    it('should return false for a pid which does not exist', function () {
        assert.strictEqual(pid_exists(999999), false); // 🎲 unlikely to exist
    });
    // kill(0, 0) and kill(-1, 0) would succeed for the caller's own group
    // and for every process of the user: such ids must never be probed
    [0, 1, -1, NaN, 1.5, undefined, null, '123'].forEach(function (pid) {
        it(`should throw TypeError for ${String(pid)}`, function () {
            assert.throws(() => pid_exists(pid), TypeError);
        });
    });
});
