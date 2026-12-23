const assert = require('assert');
const events = require('events');
const pid_descendants = require('./pid_descendants');
const pid_stat = require('./pid_stat');
const shell_spawn = require('./shell_spawn');
const wait_while = require('./wait_while');

describe('pid_descendants', function () {
    before(function () {
        if (!pid_stat(process.pid)) {
            this.skip(); // a system without /proc
        }
    });
    it('should list the children, then theirs', async function () {
        let stdout = '';

        const proc = shell_spawn(['sh', '-c', `sh -c 'echo $$; sleep 10; echo' & echo $$; wait`]);
        proc.stdout.on('data', function (buf) {
            stdout += buf;
        });
        await wait_while(() => (stdout.split('\n').length < 3) || (pid_descendants(proc.pid).length < 2));
        const [child, grandchild] = pid_descendants(proc.pid);
        try {
            assert.deepStrictEqual(stdout.trim().split('\n').map(Number).sort(), [proc.pid, child].sort());
            assert.strictEqual(pid_stat(child).ppid, proc.pid);
            assert.strictEqual(pid_stat(grandchild).ppid, child);
            assert.ok(pid_descendants(process.pid).includes(grandchild));
        }
        finally {
            for (const pid of [proc.pid, child, grandchild]) {
                process.kill(pid);
            }
        }
    });
    it('should be empty for a process that has started nothing, and for none', async function () {
        const proc = shell_spawn(['cat']);
        await events.once(proc, 'spawn');
        assert.deepStrictEqual(pid_descendants(proc.pid), []);
        proc.stdin.end();
        assert.deepStrictEqual(pid_descendants(999999), []); // 🎲 unlikely to exist
    });
});
