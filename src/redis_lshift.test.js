const assert = require('assert');
const net = require('net');
const redis_lshift = require('./redis_lshift');
const {inspect} = require('util');

const REDIS_HOST = '127.0.0.1';
const REDIS_PORT = 6379;
const REDIS_AUTH = null;
const REDIS_QUEUE = 'TESTING';

describe('redis_lshift', function () {
    before(async function () {
        if (!await redis_available()) {
            this.skip();
        }
    });
    it('should work with redis@1', async function () {
        await test_1_2_3(require('redis-v1'));
    });
    it('should work with redis@2', async function () {
        await test_1_2_3(require('redis-v2'));
    });
    it('should work with redis@3', async function () {
        await test_1_2_3(require('redis-v3'));
    });
    it('should work with redis@4', async function () {
        await test_4(require('redis-v4'));
    });
    it('should work with redis@5', async function () {
        await test_4(require('redis-v5'));
    });
    it('should work with redis@6', async function () {
        await test_4(require('redis-v6'));
    });
});

describe('redis_lshift, limit', function () {
    // With no client at all: nothing has been sent
    for (const limit of [0, -1, 1.5, '0', '', 'all', null, true, [2], new Date(2), 2n, Infinity]) {
        it(`should refuse ${inspect(limit)}`, async function () {
            await assert.rejects(redis_lshift({}, REDIS_QUEUE, limit), {message: '[limit] should be a positive integer.'});
        });
    }
    for (const limit of [2**53, 1e21, '1e21', Number.MAX_VALUE]) {
        it(`should refuse ${inspect(limit)}`, async function () {
            await assert.rejects(redis_lshift({}, REDIS_QUEUE, limit), {message: '[limit] should be at most 9007199254740991.'});
        });
    }
});

describe('redis_lshift, refused', function () {
    // redis@4.6.11 and before resolve with the error in the place of the items;
    // the redis@4 tested above is newer, and rejects by itself
    it('should reject when a client resolves with the error', async function () {
        const refused = new Error('WRONGTYPE Operation against a key');
        const multi = {LRANGE: () => multi, LTRIM: () => multi, exec: async () => [refused, refused]};
        await assert.rejects(redis_lshift({multi: () => multi}, REDIS_QUEUE), v => v === refused);
    });
});

// Without a handler, a connection error (e.g. redis dying mid-test) is an
// uncaught 'error' event: it kills the whole mocha process and gets
// attributed to whatever unrelated test happens to be running.
function ignore_errors(r)
{
    r.on('error', function () {});
}

function redis_available()
{
    return new Promise(function (resolve) {
        const socket = net.connect(REDIS_PORT, REDIS_HOST);
        socket.setTimeout(500);
        socket.once('connect', function () {
            socket.destroy();
            resolve(true);
        });
        socket.once('error', function () {
            resolve(false);
        });
        socket.once('timeout', function () {
            socket.destroy();
            resolve(false);
        });
    });
}

async function test_1_2_3(redis)
{
    const r = redis.createClient(REDIS_PORT, REDIS_HOST, {password: REDIS_AUTH || undefined});
    ignore_errors(r);
    try {
        const expected = 'aa,bb,cc,dd,ee'.split(',');
        await new Promise(function (resolve, reject) {
            r.del(REDIS_QUEUE, (e,v) => e ? reject(e) : resolve(v));
        });
        await new Promise(function (resolve, reject) {
            r.rpush(REDIS_QUEUE, ...expected, (e,v) => e ? reject(e) : resolve(v));
        });
        const actual = await redis_lshift(r, REDIS_QUEUE, 2);
        // as text: a limit read from the environment
        const others = await redis_lshift(r, REDIS_QUEUE, '3');
        assert.deepStrictEqual([actual, others], [expected.slice(0, 2), expected.slice(2)]);
        // '1e1' is no integer to redis: the items came, and stayed in the list
        await new Promise(function (resolve, reject) {
            r.rpush(REDIS_QUEUE, ...expected, (e,v) => e ? reject(e) : resolve(v));
        });
        assert.deepStrictEqual(await redis_lshift(r, REDIS_QUEUE, '1e1'), expected);
        assert.deepStrictEqual(await redis_lshift(r, REDIS_QUEUE), []);
        // A key that is no list
        await new Promise(function (resolve, reject) {
            r.set(REDIS_QUEUE, 'text', (e,v) => e ? reject(e) : resolve(v));
        });
        await assert.rejects(redis_lshift(r, REDIS_QUEUE), /WRONGTYPE/);
        await new Promise(function (resolve, reject) {
            r.del(REDIS_QUEUE, (e,v) => e ? reject(e) : resolve(v));
        });
    }
    finally {
        await r.quit();
    }
}

async function test_4(redis)
{
    const r = redis.createClient(REDIS_PORT, REDIS_HOST, {password: REDIS_AUTH || undefined});
    ignore_errors(r);
    await r.connect();
    try {
        const expected = 'aa,bb,cc,dd,ee'.split(',');
        await r.DEL(REDIS_QUEUE);
        await r.RPUSH(REDIS_QUEUE, expected);
        const actual = await redis_lshift(r, REDIS_QUEUE, 2);
        // as text: a limit read from the environment
        const others = await redis_lshift(r, REDIS_QUEUE, '3');
        assert.deepStrictEqual([actual, others], [expected.slice(0, 2), expected.slice(2)]);
        // '1e1' is no integer to redis
        await r.RPUSH(REDIS_QUEUE, expected);
        assert.deepStrictEqual(await redis_lshift(r, REDIS_QUEUE, '1e1'), expected);
        assert.deepStrictEqual(await redis_lshift(r, REDIS_QUEUE), []);
        // A key that is no list
        await r.SET(REDIS_QUEUE, 'text');
        await assert.rejects(redis_lshift(r, REDIS_QUEUE), /2 commands failed/);
        await r.DEL(REDIS_QUEUE);
    }
    finally {
        // quit() is deprecated in redis@5+ in favor of close()
        await (r.close ? r.close() : r.quit());
    }
}
