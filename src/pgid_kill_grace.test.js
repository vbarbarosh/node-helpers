const assert = require('assert');
const child_process = require('child_process');
const events = require('events');
const fs = require('fs');
const pgid_exists = require('./pgid_exists');
const pgid_kill_grace = require('./pgid_kill_grace');
const pid_exists = require('./pid_exists');
const pid_stat = require('./pid_stat');
const shell_spawn = require('./shell_spawn');
const wait_while = require('./wait_while');

describe('pgid_kill_grace', function () {

    it('happy path', async function () {
        const proc = await shell_spawn(['sleep', '1m'], {detached: true}).init();
        assert(pgid_exists(proc.pid));
        await pgid_kill_grace(proc.pid);
        assert(!pgid_exists(proc.pid));
    });

    it('should send SIGKILL when a program hands over to one that takes no notice of SIGTERM', async function () {
        if (!pid_stat(process.pid)) {
            this.skip(); // a system without /proc
        }
        const logs = [];
        const readdirSync = fs.readdirSync;
        const proc = shell_spawn([`${__dirname}/pgid_exists.d/zombie-leader.sh`, `${__dirname}/pgid_kill_grace.d/hand-over.sh`]);
        const [pgid, pid] = String(await events.once(proc.stdout, 'data')).split(' ').map(Number);
        try {
            await wait_while(() => !pid_stat(pgid).zombie);

            // The first look at /proc: the program hands over once the list is taken
            const list = fs.readdirSync('/proc');
            fs.readdirSync = function () {
                fs.readdirSync = readdirSync;
                while (pid_exists(pid)) {
                    child_process.spawnSync('sleep', ['0.01']);
                }
                return list;
            };
            await pgid_kill_grace(pgid, {grace_timeout_ms: 300, log: v => logs.push(v)});
            assert.match(logs.join('\n'), /sending SIGKILL/);
            assert.strictEqual(pgid_exists(pgid), false);
        }
        finally {
            fs.readdirSync = readdirSync;
            process.kill(-pgid, 'SIGKILL');
            proc.kill();
        }
    });

    it('should take the grace period from a text', async function () {
        const logs = [];
        const proc = shell_spawn(['sh', '-c', 'trap "" TERM; echo ready; exec sleep 1'], {detached: true});
        await events.once(proc.stdout, 'data');
        await pgid_kill_grace(proc.pid, {grace_timeout_ms: '50', log: v => logs.push(v)});
        assert.match(logs.join('\n'), /sending SIGKILL/);
    });

    // handling errors and edge cases

    it('should throw "Failed to send SIGTERM to process group 123"', async function () {
        const pgid = 999999; // 🎲 unlikely to exist
        assert(!pgid_exists(pgid));
        await assert.rejects(pgid_kill_grace(pgid), /Failed to send SIGTERM to process group \d+:/);
    });

    // kill(-0, SIGTERM) would terminate the caller's own group and
    // kill(-1, SIGTERM) every process of the user: reject before signalling
    [0, 1, -1, NaN, 1.5, undefined, null, '123'].forEach(function (pgid) {
        it(`should throw TypeError for ${String(pgid)} without sending a signal`, async function () {
            const logs = [];
            await assert.rejects(pgid_kill_grace(pgid, {log: s => logs.push(s)}), TypeError);
            assert.deepStrictEqual(logs, []);
        });
    });
});
