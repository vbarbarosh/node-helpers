const assert = require('assert');
const events = require('events');
const fs = require('fs');
const pgid_exists = require('./pgid_exists');
const pid_stat = require('./pid_stat');
const shell_spawn = require('./shell_spawn');
const wait_while = require('./wait_while');

describe('pgid_exists', function () {
    it('should return true for a running group and false after it exits', async function () {
        const proc = await shell_spawn(['sleep', '1m'], {detached: true}).init();
        assert.strictEqual(pgid_exists(proc.pid), true);
        process.kill(-proc.pid, 'SIGKILL');
        await wait_while(() => pgid_exists(proc.pid));
        assert.strictEqual(pgid_exists(proc.pid), false);
    });
    it('should return false for a zombie, though it still takes signals', async function () {
        if (!pid_stat(process.pid)) {
            this.skip(); // a system without /proc
        }
        const proc = shell_spawn([`${__dirname}/pid_exists.d/zombie.sh`]);
        try {
            const pgid = Number(await events.once(proc.stdout, 'data'));
            await wait_while(() => !pid_stat(pgid).zombie);
            assert.strictEqual(process.kill(-pgid, 0), true);
            assert.strictEqual(pgid_exists(pgid), false);
        }
        finally {
            proc.kill();
        }
    });
    describe('with a program beside a zombie', function () {
        let pgid;
        let pid;
        let proc;
        before(function () {
            if (!pid_stat(process.pid)) {
                this.skip(); // a system without /proc
            }
        });
        beforeEach(async function () {
            const program = ['sh', '-c', 'echo $PGID $$; exec sleep 10'];
            proc = shell_spawn([`${__dirname}/pgid_exists.d/zombie-leader.sh`, ...program]);
            [pgid, pid] = String(await events.once(proc.stdout, 'data')).split(' ').map(Number);
            await wait_while(() => !pid_stat(pgid).zombie);
        });
        afterEach(function () {
            process.kill(-pgid, 'SIGKILL');
            proc.kill();
        });
        it('should return true', function () {
            assert.strictEqual(pgid_exists(pgid), true);
        });
        it('should return true when the program has started since the list was taken', function () {
            const list = fs.readdirSync('/proc').filter(v => v !== String(pid));
            assert.strictEqual(pgid_exists_on([list], pgid), true);
        });
        it('should return true when the one that started it has come and gone since', function () {
            const list = fs.readdirSync('/proc').filter(v => v !== String(pid));
            const gone = '999999'; // 🎲 unlikely to exist
            assert.strictEqual(pgid_exists_on([list, [...list, gone]], pgid), true);
        });
        it('should return true when the list has nobody of the group', function () {
            assert.strictEqual(pgid_exists_on([[]], pgid), true);
        });
    });
    it('should return false for a group which does not exist', function () {
        assert.strictEqual(pgid_exists(999999), false); // 🎲 unlikely to exist
    });
    // kill(-0, 0) and kill(-1, 0) would succeed for the caller's own group
    // and for every process of the user: such ids must never be probed
    [0, 1, -1, NaN, 1.5, undefined, null, '123'].forEach(function (pgid) {
        it(`should throw TypeError for ${String(pgid)}`, function () {
            assert.throws(() => pgid_exists(pgid), TypeError);
        });
    });
});

// Each look at /proc finds the next one of the lists, then what is there
function pgid_exists_on(lists, pgid)
{
    const readdirSync = fs.readdirSync;
    fs.readdirSync = function (...args) {
        return lists.shift() ?? readdirSync(...args);
    };
    try {
        return pgid_exists(pgid);
    }
    finally {
        fs.readdirSync = readdirSync;
    }
}
