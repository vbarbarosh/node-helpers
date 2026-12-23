const assert = require('assert');
const events = require('events');
const fs = require('fs');
const fs_path_join = require('./fs_path_join');
const fs_tempdir = require('./fs_tempdir');
const pid_stat = require('./pid_stat');
const shell_spawn = require('./shell_spawn');
const wait_while = require('./wait_while');

describe('pid_stat', function () {
    before(function () {
        if (!fs.existsSync('/proc/self/stat')) {
            this.skip();
        }
    });
    it('should tell of a process that runs', function () {
        const {ppid, threads, zombie} = pid_stat(process.pid);
        assert.deepStrictEqual([ppid, threads > 1, zombie], [process.ppid, true, false]);
    });
    it('should tell of a process that has ended and is still asked for by nobody', async function () {
        const proc = shell_spawn([`${__dirname}/pid_exists.d/zombie.sh`]);
        try {
            const pid = Number(await events.once(proc.stdout, 'data'));
            await wait_while(() => !pid_stat(pid).zombie);
            assert.deepStrictEqual(pid_stat(pid), {state: 'Z', ppid: proc.pid, pgid: pid, threads: 1, zombie: true});
        }
        finally {
            proc.kill();
        }
    });
    it('should not be led astray by the name of a program', async function () {
        await fs_tempdir(async function (d) {
            const file = fs_path_join(d, 'a) Z 1 (b');
            fs.writeFileSync(file, '#!/bin/sh\necho started\nread line\n', {mode: 0o755});
            const proc = shell_spawn([file]);
            await events.once(proc.stdout, 'data');
            const {ppid, zombie} = pid_stat(proc.pid);
            proc.stdin.end();
            assert.deepStrictEqual([ppid, zombie], [process.pid, false]);
        });
    });
    it('should be null for a process which does not exist', function () {
        assert.strictEqual(pid_stat(999999), null); // 🎲 unlikely to exist
    });
});
