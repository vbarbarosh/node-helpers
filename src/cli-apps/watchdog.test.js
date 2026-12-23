const assert = require('assert');
const fs = require('fs');
const path = require('path');
const pid_exists = require('../pid_exists');
const shell = require('../shell');
const shell_spawn = require('../shell_spawn');
const stream = require('stream');
const stream_each = require('../stream_each');
const stream_lines = require('../stream_lines');
const wait_while = require('../wait_while');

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
    for (const [signal, exit_code] of Object.entries({SIGHUP: 129, SIGINT: 130, SIGQUIT: 131, SIGTERM: 143})) {
        it(`should stop the command and remove the socket on ${signal}`, async function () {
            const {proc, pid, socket_path} = await start_watchdog();
            process.kill(proc.pid, signal);
            await assert.rejects(proc.promise(), {message: `Process terminated with code ${exit_code} and signal null`});
            assert.strictEqual(pid_exists(pid), false);
            assert.strictEqual(fs.existsSync(socket_path), false);
        });
    }
    it('should stop the command and remove the socket when its output is gone too', async function () {
        const {proc, pid, socket_path} = await start_watchdog();

        // As with a terminal that closes: each line the watchdog writes fails
        proc.stdout.destroy();
        proc.stderr.destroy();
        process.kill(proc.pid, 'SIGHUP');
        await assert.rejects(proc.promise(), {message: 'Process terminated with code 129 and signal null'});
        assert.strictEqual(pid_exists(pid), false);
        assert.strictEqual(fs.existsSync(socket_path), false);
    });
    it('should stop the command and remove the socket when the watchdog itself fails', async function () {
        const {proc, pid, socket_path} = await start_watchdog({NODE_OPTIONS: `--require "${__dirname}/watchdog.d/fail-on-sigusr2.js"`});
        assert.strictEqual(fs.existsSync(socket_path), true);
        process.kill(proc.pid, 'SIGUSR2');
        await assert.rejects(proc.promise());
        assert.strictEqual(fs.existsSync(path.dirname(socket_path)), false);
        await wait_while(() => pid_exists(pid)); // told to stop, not waited for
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
    it('should warn of a connection without a ping before it stops the command', async function () {
        const env = {...process.env, WATCHDOG_INTERVAL: 2000, __TESTING__: 1};
        const proc = shell_spawn([`${__dirname}/watchdog.js`, `${__dirname}/watchdog.d/connect_no_ping.js`], {env});
        const stdout = [];
        try {
            await Promise.all([
                stream.promises.pipeline(proc.stdout, stream_lines(), stream_each(v => stdout.push(v))),
                assert.rejects(proc.promise(), {message: 'Process terminated with code 124 and signal null'}),
            ]);
            const lines = stdout.filter(v => /watchdog_(warn|end_error)/.test(v));
            assert.strictEqual(lines.length, 2, stdout.join('\n'));
            assert.match(lines[0], /\[watchdog_warn\].+Not a heartbeat: expected PING, received 0 bytes/);
            assert.match(lines[1], /\[watchdog_end_error\] pings=0 \| No heartbeat for the last 2000ms/);
        }
        finally {
            if (pid_exists(proc.pid)) {
                process.kill(proc.pid, 'SIGTERM');
            }
        }
    });
});

// Runs `sh` under the watchdog: it tells its pid, then sleeps
async function start_watchdog(more_env = {})
{
    let stdout = '';

    const env = {...process.env, WATCHDOG_INTERVAL: 10000, __TESTING__: 1, ...more_env};

    // The command outlives the time limit of a test: only the watchdog ends it in time
    const proc = shell_spawn([`${__dirname}/watchdog.js`, 'sh', '-c', 'echo "command $$"; exec sleep 30'], {env});
    proc.stdout.on('data', function (buf) {
        stdout += buf;
    });

    // Until it has told, or the watchdog has ended without starting it
    await wait_while(() => !/^command \d+$/m.test(stdout) && (proc.exitCode === null) && (proc.signalCode === null));
    assert.match(stdout, /^command \d+$/m);
    return {
        proc,
        pid: Number(stdout.match(/^command (\d+)$/m)[1]),
        socket_path: stdout.match(/\[watchdog_socket_path\] (.+)/)[1],
    };
}
