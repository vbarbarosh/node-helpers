const Promise = require('bluebird');
const assert = require('assert');
const countdown = require('./countdown');

describe('countdown', function () {
    it('should resolve with the value', async function () {
        assert.strictEqual(await countdown({value: Promise.delay(10).then(() => 'x')}), 'x');
    });
    it('should support fn instead of value', async function () {
        assert.strictEqual(await countdown({fn: () => Promise.delay(10).then(() => 'x')}), 'x');
    });
    it('should call tick every tick_ms', async function () {
        let calls = 0;
        await countdown({value: Promise.delay(50), tick_ms: 10, tick: () => calls++});
        assert(calls >= 2, `calls=${calls}`);
    });
    it('should reject with Timeout', async function () {
        await reject_ms({timeout: 30, tick_ms: 10});
    });
    it('should reject on time, not at the next tick', async function () {
        // Whether a call was late depended on the part of a millisecond it began in
        const calls = [];
        for (let i = 0; i < 50; ++i) {
            calls.push(reject_ms({timeout: 20 + i, tick_ms: 1500}));
            await new Promise(v => setImmediate(v));
        }
        for (const [i, ms] of (await Promise.all(calls)).entries()) {
            assert(ms >= 20 + i && ms < 1000, `timeout=${20 + i} ms=${ms}`);
        }
    });
    it('should reject on time when the timers fire early', async function () {
        const {setTimeout} = globalThis;
        globalThis.setTimeout = function (fn, ms) {
            return setTimeout(fn, Math.max(1, ms - 3));
        };
        try {
            const ms = await reject_ms({timeout: 50, tick_ms: 1500});
            assert(ms >= 50 && ms < 1000, `ms=${ms}`);
        }
        finally {
            globalThis.setTimeout = setTimeout;
        }
    });
    it('should reject on time when the clock is set back meanwhile', async function () {
        const {now} = Date;
        const promise = reject_ms({timeout: 50, tick_ms: 1500});
        Date.now = function () {
            return now() - 3600000;
        };
        try {
            const ms = await promise;
            assert(ms >= 50 && ms < 1000, `ms=${ms}`);
        }
        finally {
            Date.now = now;
        }
    });
    it('should take a timeout as long as a timer can be, and longer', async function () {
        const warnings = [];
        process.on('warning', listener);
        try {
            for (const timeout of [2147483647, 2147483648, Infinity]) {
                let calls = 0;
                await countdown({value: Promise.delay(20), timeout, tick_ms: 1500, tick: () => ++calls});
                assert.strictEqual(calls, 1);
            }
        }
        finally {
            process.off('warning', listener);
        }
        assert.deepStrictEqual(warnings, []);
        function listener(warning) {
            warnings.push(warning.message);
        }
    });
    it('should reject when tick throws and stop the timers', async function () {
        let calls = 0;
        await assert.rejects(countdown({
            value: new Promise(() => {}),
            tick_ms: 10,
            tick: function () {
                ++calls;
                throw new Error('boom');
            },
        }), /boom/);
        // The interval must be cleared: with the leak, tick would keep
        // firing and each throw would be an uncaughtException.
        await Promise.delay(50);
        assert.strictEqual(calls, 1);
    });
});

// After how many milliseconds a countdown for something that never comes rejects.
// One that does not is ended after a second: a test that fails still has to put
// the clock back, and a countdown that goes on would keep the run from ending
async function reject_ms(options)
{
    const ctx = {value: new Promise(() => {}), ...options};
    const begin = performance.now();
    const timer = setTimeout(() => ctx.reject(new Error('no Timeout within a second')), 1000);
    try {
        await assert.rejects(countdown(ctx), /^Error: Timeout$/);
    }
    finally {
        clearTimeout(timer);
    }
    return performance.now() - begin;
}
