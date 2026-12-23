const assert = require('assert');
const fs = require('fs');
const fs_path_resolve = require('./fs_path_resolve');
const fs_tempdir = require('./fs_tempdir');
const pid_exists = require('./pid_exists');
const pid_stat = require('./pid_stat');
const redis_poll_zshift_spawn_rpush = require('./redis_poll_zshift_spawn_rpush');
const wait_while = require('./wait_while');

describe('redis_poll_zshift_spawn_rpush', function () {
    it('should skip valid-JSON non-object entries and keep polling', async function () {
        const valid = {uid: 'u1', expires_at: new Date(Date.now() + 60*1000).toJSON()};
        const redis = make_fake_redis(['null', '"str"', '1', 'true', JSON.stringify(valid)]);
        const log = make_log();

        await assert.rejects(redis_poll_zshift_spawn_rpush({
            ...make_options(),
            log,
            redis,
            spawn_command: 'true',
        }), /STOP/);

        assert.strictEqual(log.lines.filter(v => v.startsWith('[waiter_error_parse]')).length, 4);
        assert.deepStrictEqual(redis.pushed.map(v => v.type), ['user_friendly_status', 'resolve']);
        assert.strictEqual(redis.pushed[1].uid, 'u1');
    });
    it('should finish the job when one of its status messages is lost', async function () {
        const valid = {uid: 'u1', expires_at: new Date(Date.now() + 60*1000).toJSON()};
        const redis = make_fake_redis([JSON.stringify(valid)]);
        const {rPush} = redis;
        redis.rPush = async function (queue, value) {
            if (JSON.parse(value).value === '1 of 2') {
                throw new Error('Socket closed unexpectedly');
            }
            return rPush(queue, value);
        };
        // It ends a process, but mocha says nothing about it
        const unhandled = [];
        const listener = error => unhandled.push(error);
        process.on('unhandledRejection', listener);
        try {
            await fs_tempdir(async function (d) {
                const spawn_command = fs_path_resolve(d, 'job');
                await fs.promises.writeFile(spawn_command, '#!/bin/sh\necho "1 of 2" >&3\necho "2 of 2" >&3\n', {mode: 0o755});
                await assert.rejects(redis_poll_zshift_spawn_rpush({...make_options(), log: make_log(), redis, spawn_command}), /STOP/);
            });
        }
        finally {
            process.off('unhandledRejection', listener);
        }
        assert.deepStrictEqual(unhandled, []);
        assert.deepStrictEqual(redis.pushed.map(v => v.value), ['Started...', '2 of 2', null]);
        assert.strictEqual(redis.pushed[2].type, 'resolve');
    });
    it('should not keep a job waiting for its input', async function () {
        this.timeout(10000);
        const {redis} = await run_job('timeout 3 cat >/dev/null\n');
        assert.strictEqual(redis.pushed.at(-1).type, 'resolve');
    });
    it('should end a job that is still running when its message expires', async function () {
        this.timeout(10000);
        const {redis} = await run_job('exec sleep 3\n', 300);
        assert.strictEqual(redis.pushed.at(-1).type, 'error');
        assert.match(redis.pushed.at(-1).value, /Expired/);
    });
    it('should end what the job has started as well', async function () {
        if (!pid_stat(process.pid)) {
            this.skip(); // a system without /proc
        }
        this.timeout(20000);

        // The one that hangs is started by a program of the job
        const {log, redis} = await run_job('sh -c "sleep 30 & echo pid \\$!; wait"\n', 1500);
        assert.match(redis.pushed.at(-1).value, /Expired/);
        const pid = Number(log.lines.join('\n').match(/pid (\d+)/)[1]);
        const deadline = Date.now() + 5000;
        await wait_while(() => pid_exists(pid) && (Date.now() < deadline));
        const is_left = pid_exists(pid);
        if (is_left) {
            process.kill(pid);
        }
        assert.strictEqual(is_left, false);
    });
    it('should take a job for done that has ended before its message expires', async function () {
        // What it leaves behind holds the answer back for a second, over the expiry
        const {redis} = await run_job('sleep 3 &\n', 500);
        assert.strictEqual(redis.pushed.at(-1).type, 'resolve');
    });
    it('should not end a job whose message is valid for months', async function () {
        const {redis} = await run_job('sleep 0.2\n', 60*24*60*60*1000);
        assert.strictEqual(redis.pushed.at(-1).type, 'resolve');
    });
    it('should keep the lines that come after the job has exited', async function () {
        const {log, redis} = await run_job(`(sleep 0.1; echo 'out of memory' >&2) &\nexit 3\n`);
        assert.ok(log.lines.includes('[worker_stderr] out of memory'), log.lines.join('\n'));
        assert.match(redis.pushed.at(-1).value, /Process terminated with code 3/);
    });
    it('should not wait for a process the job has left behind', async function () {
        this.timeout(10000);
        const begin = Date.now();
        const {log, redis} = await run_job('sleep 30 &\necho $!\n');
        const elapsed = Date.now() - begin;
        process.kill(Number(log.lines.find(v => v.startsWith('[worker_stdout]')).split(' ')[1]));
        assert.strictEqual(redis.pushed.at(-1).type, 'resolve');
        assert.ok(elapsed < 8000, `${elapsed} ms`);
    });
    it('should keep a last line without \\n when a process is left behind', async function () {
        this.timeout(10000);
        const {log, redis} = await run_job([
            'sleep 3 &',
            'printf "frame 2 of 200"',
            'printf "out of memory" >&2',
            'printf "Rendering..." >&3',
            'exit 3',
        ].join('\n'));
        assert.ok(log.lines.includes('[worker_stdout] frame 2 of 200'), log.lines.join('\n'));
        assert.ok(log.lines.includes('[worker_stderr] out of memory'), log.lines.join('\n'));
        assert.deepStrictEqual(redis.pushed.map(v => v.type), ['user_friendly_status', 'user_friendly_status', 'error']);
        assert.strictEqual(redis.pushed[1].value, 'Rendering...');
    });
});

// Runs one job, a shell script, through the poll loop
async function run_job(script, valid_ms = 60*1000)
{
    const redis = make_fake_redis([JSON.stringify({uid: 'u1', expires_at: new Date(Date.now() + valid_ms).toJSON()})]);
    const log = make_log();
    await fs_tempdir(async function (d) {
        const spawn_command = fs_path_resolve(d, 'job');
        await fs.promises.writeFile(spawn_command, `#!/bin/sh\n${script}`, {mode: 0o755});
        await assert.rejects(redis_poll_zshift_spawn_rpush({...make_options(), log, redis, spawn_command}), /STOP/);
    });
    return {log, redis};
}

// redis@4-style client backed by an array of entries; exec() throws STOP
// once the queue is drained so the (otherwise endless) poll loop returns.
function make_fake_redis(entries)
{
    const pushed = [];
    return {
        pushed,
        multi() {
            return {
                ZRANGE() {
                    return this;
                },
                ZREMRANGEBYRANK() {
                    return this;
                },
                async exec() {
                    if (entries.length === 0) {
                        throw new Error('STOP');
                    }
                    return [[entries.shift()], 1];
                },
            };
        },
        async rPush(queue, value) {
            pushed.push(JSON.parse(value));
            return pushed.length;
        },
    };
}

function make_log(lines = [])
{
    const log = line => lines.push(line);
    log.lines = lines;
    log.spawn = () => make_log(lines);
    return log;
}

function make_options()
{
    return {
        redis_input_queue: 'test_input',
        redis_output_queue: 'test_output',
        version: '1.0.0',
        log_waiter_begin: 'waiter_begin',
        log_waiter_end: 'waiter_end',
        log_waiter_sleep: 'waiter_sleep',
        log_waiter_rpush: 'waiter_rpush',
        log_waiter_error: 'waiter_error',
        log_waiter_error_parse: 'waiter_error_parse',
        log_waiter_error_no_uid: 'waiter_error_no_uid',
        log_worker_begin: 'worker_begin',
        log_worker_end_ok: 'worker_end_ok',
        log_worker_end_error: 'worker_end_error',
        log_worker_stdout: 'worker_stdout',
        log_worker_stderr: 'worker_stderr',
        log_worker_user_friendly_status: 'worker_user_friendly_status',
    };
}
