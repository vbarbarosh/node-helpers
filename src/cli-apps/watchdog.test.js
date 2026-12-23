const assert = require('assert');
const fs = require('fs');
const path = require('path');
const pid_exists = require('../pid_exists');
const shell = require('../shell');
const shell_spawn = require('../shell_spawn');
const stream = require('stream');
const stream_each = require('../stream_each');
const stream_lines = require('../stream_lines');

// watchdog true -> race condition; true exists too quickly; bug in shell_spawn

describe('watchdog', function () {
    // Limits only end a test that hangs: a busy computer may need seconds to start a program
    this.timeout(20000);
    it('--help prints usage and exits 0', async function () {
        const stdout = await shell([`${__dirname}/watchdog.js`, '--help']);
        assert.match(stdout, /^usage: watchdog/);
    });
    it('--version prints version and exits 0', async function () {
        const stdout = await shell([`${__dirname}/watchdog.js`, '--version']);
        assert.match(stdout, /^watchdog v\d/);
    });
    it('Happy Path', async function () {
        const env = {...process.env, WATCHDOG_INTERVAL: 10000, __TESTING__: 1};
        const proc = shell_spawn([`${__dirname}/watchdog.js`, `${__dirname}/watchdog.d/quick-exit-after-2-pings.js`], {env});
        try {
            const stdout = [];
            await Promise.all([
                stream.promises.pipeline(proc.stdout, stream_lines(), stream_each(v => stdout.push(v))),
                proc.promise(),
            ]);
            assert.strictEqual(stdout.filter(v => v.includes('[watchdog_ping]')).length, 2);
            assert.strictEqual(stdout.filter(v => v.includes('[watchdog_end_ok] pings=2')).length, 1);
        }
        finally {
            if (pid_exists(proc.pid)) {
                process.kill(proc.pid, 'SIGTERM');
            }
        }
    });
    it('should end as the command did when a client stays behind', async function () {
        const env = {...process.env, WATCHDOG_INTERVAL: 10000, __TESTING__: 1};
        const stdout = await shell([`${__dirname}/watchdog.js`, `${__dirname}/watchdog.d/quick-exit-client-stays.js`], {env});
        assert.match(stdout, /\[watchdog_end_ok\] pings=0/);
        assert.doesNotMatch(stdout, /\[watchdog_dispose_error\]/);
    });
    it('should end as the command did when its own socket cannot be removed', async function () {
        const env = {...process.env, WATCHDOG_INTERVAL: 10000, __TESTING__: 1};
        const stdout = await shell([`${__dirname}/watchdog.js`, `${__dirname}/watchdog.d/quick-exit-socket-stays.js`], {env});
        const dir = path.dirname(stdout.match(/\[watchdog_socket_path\] (.+)/)[1]);
        fs.chmodSync(dir, 0o700);
        fs.rmSync(dir, {recursive: true});
        assert.match(stdout, /\[watchdog_dispose_error\] EACCES/);
        assert.match(stdout, /\[watchdog_end_ok\] pings=0/);
    });
    it('should end as the command did when a zombie stays in its group', async function () {
        if (!fs.existsSync('/proc/self/stat')) {
            this.skip(); // zombies count as alive there
        }
        const env = {...process.env, WATCHDOG_INTERVAL: 10000, __TESTING__: 1};
        const stdout = await shell([`${__dirname}/watchdog.js`, `${__dirname}/watchdog.d/quick-exit-zombie-stays.js`], {env});
        assert.match(stdout, /\[watchdog_end_ok\] pings=0/);
        assert.doesNotMatch(stdout, /SIGKILL/);
    });
    it('should end as the command did when what it left behind cannot be stopped', async function () {
        const env = {...process.env, WATCHDOG_INTERVAL: 10000, __TESTING__: 1, NODE_OPTIONS: `--require "${__dirname}/watchdog.d/refuse-sigterm.js"`};
        const command = 'sleep 1 >/dev/null 2>&1 & exit 7';
        await assert.rejects(shell([`${__dirname}/watchdog.js`, 'sh', '-c', command], {env}), {code: 7});
    });
    it('Hang after 1 ping', async function () {
        const env = {...process.env, WATCHDOG_INTERVAL: 2000, __TESTING__: 1};
        const proc = shell_spawn([`${__dirname}/watchdog.js`, `${__dirname}/watchdog.d/quick-hang-after-1-ping.js`], {env});
        const stdout = [];
        try {
            await Promise.all([
                stream.promises.pipeline(proc.stdout, stream_lines(), stream_each(v => stdout.push(v))),
                assert.rejects(proc.promise().timeout(15000), {message: 'Process terminated with code 124 and signal null'}),
            ]);
            assert.strictEqual(stdout.filter(v => v.includes('[watchdog_ping]')).length, 1);
            assert.strictEqual(stdout.filter(v => v.includes('[watchdog_end_error] pings=1 | No heartbeat for the last 2000ms')).length, 1);
        }
        finally {
            if (pid_exists(proc.pid)) {
                process.kill(proc.pid, 'SIGTERM');
            }
        }
    });
});
