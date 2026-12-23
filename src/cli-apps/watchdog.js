#!/usr/bin/env node

const ExitCodeError = require('../errors/ExitCodeError');
const HeartbeatServer = require('../HeartbeatServer');
const Promise = require('bluebird');
const _try = require('../_try');
const cli = require('../cli');
const cuid = require('@paralleldrive/cuid2');
const format_ms3 = require('../format_ms3');
const format_thousands = require('../format_thousands');
const fs = require('fs');
const ignore = require('../ignore');
const make = require('@vbarbarosh/type-helpers/src/make');
const path = require('path');
const pgid_exists = require('../pgid_exists');
const pgid_kill_grace = require('../pgid_kill_grace');
const pkg = require('../../package.json');
const shell_spawn = require('../shell_spawn');

let PING_COUNTER = 0;

const STARTED_AT = Date.now();
const LOGS_ROOT_UID = cuid.createId();
const ARGS = process.argv.slice(2);

// The command runs in a session of its own, so none of these reaches it: a
// terminal that closes (SIGHUP), Ctrl-C (SIGINT), Ctrl-\ (SIGQUIT), kill
const SIGNALS = {SIGHUP: 129, SIGINT: 130, SIGQUIT: 131, SIGTERM: 143};

// 💎 Only the lack of a valid PING within WATCHDOG_INTERVAL is fatal

// Ctrl-C should gracefully terminate a child process and close heartbeat server
// Test
// - heartbeat server starts failed
// - heartbeat server does not close connection
// - heartbeat server sends 1G of data
// - child spawn failed
// - child receives no valid WATCHDOG_SOCKET
// - child does not send heartbeat
// - child spawns several children (watchdog → child → subchild → subsubchild)
// - watchdog has global timeout, child terminated earlier: watchdog should return immediately

cli(main, report);

function report(error)
{
    log(`[watchdog_end_error] ${render_stats()} | ${error.message} | ${ARGS.join(' ')}`);
}

async function main()
{
    // With the terminal or the reader gone each line that is written fails: the
    // command is watched, and stopped, all the same
    process.stdout.on('error', ignore);
    process.stderr.on('error', ignore);

    if (!ARGS.length) {
        usage();
        process.exit(1);
    }

    switch (ARGS[0]) {
    case '-h':
    case '--help':
        usage();
        process.exit(0);
        break;
    case '-v':
    case '--version':
        version();
        process.exit(0);
        break;
    }

    log(`[watchdog_begin] v${pkg.version}`);

    let pgid = null; // as long as the command may be running

    // Before the command starts: a signal must not end the watchdog alone
    const signal = new Promise(function (resolve, reject) {
        for (const [name, exit_code] of Object.entries(SIGNALS)) {
            process.on(name, function () {
                log(`[watchdog_${name.toLowerCase()}]`);
                reject(new ExitCodeError(exit_code, name));
            });
        }
    });
    signal.catch(ignore); // it may come before the race below

    const WATCHDOG_INTERVAL = process.env.__TESTING__
        ? make(process.env.WATCHDOG_INTERVAL, {type: 'int', min: 1, default: 5000})
        : make(process.env.WATCHDOG_INTERVAL, {type: 'int', min: 1000, default: 5000});
    const heartbeat_server = new HeartbeatServer(WATCHDOG_INTERVAL);
    const WATCHDOG_SOCKET = heartbeat_server.socket_path;

    // Should the watchdog itself fail, nothing below comes any more
    process.on('exit', function () {
        if (pgid) {
            _try(() => process.kill(-pgid, 'SIGTERM'));
        }
        _try(() => fs.unlinkSync(WATCHDOG_SOCKET));
        _try(() => fs.rmdirSync(path.dirname(WATCHDOG_SOCKET)));
    });

    heartbeat_server.on('heartbeat', () => log(`[watchdog_ping] ❤️ ${render_stats(++PING_COUNTER)}`));
    heartbeat_server.on('warning', v => log(`[watchdog_warn] ⚠️ ${v}`));

    try {
        log(`[watchdog_args] ${ARGS.join(' ')}`);
        log(`[watchdog_interval] ${WATCHDOG_INTERVAL}`);
        log(`[watchdog_socket_path] ${heartbeat_server.socket_path}`);
        const env = {...process.env, WATCHDOG_INTERVAL, WATCHDOG_SOCKET};
        const proc = shell_spawn(ARGS, {stdio: 'inherit', env, detached: true});
        pgid = proc.pid; // group id == leader pid
        await proc.init();

        try {
            await Promise.race([signal, heartbeat_server.promise(), proc.promise()]);

            // happy path
        }
        finally {
            if (pgid_exists(pgid)) {
                // Whatever happens here, the result is that of the command
                try {
                    await pgid_kill_grace(pgid, {
                        log: v => log(`[watchdog_pgid_kill_grace] ${v}`),
                    });
                }
                catch (error) {
                    log(`[watchdog_pgid_kill_grace_error] ${error.message}`);
                }
            }
            pgid = null;
        }
    }
    finally {
        log('[watchdog_dispose] Closing heartbeat server...');

        // Whatever happens here, the result is that of the command
        try {
            await Promise.resolve(heartbeat_server.dispose()).timeout(1000);
        }
        catch (error) {
            log(`[watchdog_dispose_error] ${error.message}`);
        }
    }

    log(`[watchdog_end_ok] ${render_stats()} | ${ARGS.join(' ')}`);
    process.exit(0);
}

function log(s)
{
    const ss = JSON.stringify(s).slice(1, -1).replaceAll('\\"', '"');
    if (ss[0] === '[') {
        console.log(`[${LOGS_ROOT_UID}][${format_ms3(Date.now() - STARTED_AT, true)}]${ss}`);
    }
    else {
        console.log(`[${LOGS_ROOT_UID}][${format_ms3(Date.now() - STARTED_AT, true)}] ${ss}`);
    }
}

function render_stats()
{
    return `pings=${format_thousands(PING_COUNTER)}`;
}

function usage()
{
    process.stdout.write(`
usage: watchdog <cmd> [args...]

Runs <cmd> under supervision.  Watchdog starts a heartbeat server,
spawns the child process, and expects the child to periodically send
PING messages to the provided UNIX socket.

Environment variables passed to the child:

  WATCHDOG_SOCKET   Path to the UNIX socket that accepts heartbeat
                    messages.  The child must connect and send 'PING'
                    at regular intervals, each time anew.

  WATCHDOG_INTERVAL Heartbeat interval in milliseconds.  The child must
                    send at least one PING within each interval.  If no
                    PING is received before the timeout expires, the
                    child is considered unresponsive.

Behavior:

  1) Watchdog creates a heartbeat server bound to WATCHDOG_SOCKET.
  2) Watchdog spawns <cmd> with WATCHDOG_SOCKET and WATCHDOG_INTERVAL
     injected into the child's environment.
  3) Watchdog waits for either:
        - a heartbeat timeout (no PING received in time), or
        - the child process exiting.
  4) If the heartbeat timeout expires, watchdog terminates the child
     process (SIGTERM → grace period → SIGKILL).
  5) Watchdog shuts down the heartbeat server and exits with a
     non-zero status on failure or with the child's exit code on
     normal termination.
  6) Whatever ends the watchdog ends the child process too: Ctrl-C,
     kill, a terminal that closes.  To keep both running without the
     terminal start them with setsid: nohup has no effect on Node.js.

Exit Codes:

------------------------+---------
child exit 0            | 0
child exit non-zero     | child exit code
heartbeat timeout       | 124
SIGHUP                  | 129
SIGINT                  | 130
SIGQUIT                 | 131
SIGTERM                 | 143
watchdog internal error | 1
-----------------------------------
`.trim() + '\n');
}

function version()
{
    process.stdout.write(`watchdog v${pkg.version}\n`);
}
