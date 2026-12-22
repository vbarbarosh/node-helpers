const Promise = require('bluebird');

// setTimeout takes no more: it would warn, and fire at once
const TIMER_MAX_MS = 2147483647;

/**
 * Wait for a promise/value to be settled. Meanwhile, call `tick` function every `tick_ms` milliseconds.
 * After `timeout` milliseconds, reject with 'Timeout' error.
 *
 * @see user_friendly_status
 * @see progress
 */
function countdown(ctx)
{
    let done = false;
    let timer = null;
    let timeout_timer = null;
    return new Promise(function (resolve, reject) {
        ctx.value = ctx.fn ? Promise.method(ctx.fn).call() : Promise.resolve(ctx.value);
        ctx.timeout = ctx.timeout || 0; // ⚠️ Rename to timeout_ms
        ctx.time_now = new Date();
        ctx.time_begin = new Date();
        // The time that passes, whatever the computer's clock is set to meanwhile
        const begin = performance.now();
        // No timeout means no deadline
        ctx.time_end = ctx.timeout ? Date.now() + ctx.timeout : Infinity;
        ctx.tick_ms = ctx.tick_ms || 1000;
        ctx.tick = ctx.tick || function () {};
        ctx.resolve = function (value) {
            if (done) {
                return;
            }
            done = true;
            clearInterval(timer);
            clearTimeout(timeout_timer);
            resolve(value);
        };
        ctx.reject = function (error) {
            if (done) {
                return;
            }
            done = true;
            clearInterval(timer);
            clearTimeout(timeout_timer);
            reject(error);
        };
        timer = setInterval(tick, ctx.tick_ms);
        if (ctx.timeout) {
            // The interval alone enforces the deadline only at tick_ms granularity
            timeout_timer = setTimeout(on_timeout, Math.min(ctx.timeout, TIMER_MAX_MS));
        }
        ctx.value.then(ctx.resolve, ctx.reject);
        tick();
        function on_timeout() {
            update_time();
            if (ctx.time_remained) {
                // A timer may fire a little early: wait for the rest
                timeout_timer = setTimeout(on_timeout, Math.min(ctx.time_remained, TIMER_MAX_MS));
                return;
            }
            tick();
        }
        function update_time() {
            ctx.time_now = Date.now();
            ctx.time_elapsed = Math.floor(performance.now() - begin);
            ctx.time_remained = ctx.timeout ? Math.max(0, ctx.timeout - ctx.time_elapsed) : Infinity;
        }
        function tick() {
            update_time();
            try {
                ctx.tick(ctx);
            }
            catch (error) {
                // A throwing tick must reject and clear the timers: a bare
                // throw inside setInterval is an uncaughtException, and the
                // interval would keep firing (and throwing) forever.
                ctx.reject(error);
                return;
            }
            if (!ctx.time_remained) {
                ctx.reject(new Error('Timeout'));
            }
        }
    });
}

module.exports = countdown;
