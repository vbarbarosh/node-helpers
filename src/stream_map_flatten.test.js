const assert = require('assert');
const stream = require('stream');
const stream_map_flatten = require('./stream_map_flatten');
const wait_while = require('./wait_while');
const waitcb = require('./waitcb');

describe('stream_map_flatten', function () {
    it('should pass down each item yielded by a generator', async function () {
        const out = await stream.Readable.from([1, 2]).pipe(stream_map_flatten(function* (v) {
            yield v;
            yield v * 10;
        })).toArray();
        assert.deepStrictEqual(out, [1, 10, 2, 20]);
    });
    it('should support an async generator', async function () {
        const out = await stream.Readable.from([1, 2]).pipe(stream_map_flatten(async function* (v) {
            yield v;
            yield v * 10;
        })).toArray();
        assert.deepStrictEqual(out, [1, 10, 2, 20]);
    });
    it('should support fn returning an array', async function () {
        const out = await stream.Readable.from(['a b', 'c']).pipe(stream_map_flatten(v => v.split(' '))).toArray();
        assert.deepStrictEqual(out, ['a', 'b', 'c']);
    });
    it('should reject when fn throws', async function () {
        const p = stream.promises.pipeline(stream.Readable.from([1]), stream_map_flatten(function () {
            throw new Error('boom');
        }), new stream.PassThrough({objectMode: true}));
        await assert.rejects(p, /boom/);
    });
    it('should make no more items than the reader has room for', async function () {
        let made = 0;
        let ahead = 0;

        const rs = stream.Readable.from([1]).pipe(stream_map_flatten(function* () {
            while (made < 1000) {
                yield ++made;
            }
        }));
        for await (const v of rs) {
            ahead = Math.max(ahead, made - v);
            await new Promise(vv => setImmediate(vv));
        }
        assert.strictEqual(made, 1000);
        assert.ok(ahead <= rs.readableHighWaterMark, `${ahead} items ahead`);
    });
    it('should stop a waiting generator when its reader has gone', async function () {
        let made = 0;
        let stopped = false;
        const rs = stream.Readable.from([1]).pipe(stream_map_flatten(function* () {
            try {
                while (made < 1000) {
                    yield ++made;
                }
            }
            finally {
                stopped = true;
            }
        }));
        await waitcb(v => rs.once('readable', v));
        assert.strictEqual(stopped, false);
        rs.destroy();
        await wait_while(() => !stopped);
        assert.ok(made < 1000, `${made} items made`);
    });
    it('should stop a generator at work when its reader has gone', async function () {
        let made = 0;
        let stopped = false;
        const rs = stream.Readable.from([1]).pipe(stream_map_flatten(async function* () {
            try {
                yield 'an item';
                while (++made < 1000) {
                    await new Promise(v => setImmediate(v));
                    yield null;
                }
            }
            finally {
                stopped = true;
            }
        }));
        await waitcb(v => rs.once('readable', v));
        assert.strictEqual(stopped, false);
        rs.destroy();
        await wait_while(() => !stopped);
        assert.ok(made < 1000, `${made} items made`);
    });
    it('should drop null and undefined', async function () {
        const items = await stream.Readable.from([1, 2]).pipe(stream_map_flatten(v => [v, null, undefined, v*10])).toArray();
        assert.deepStrictEqual(items, [1, 10, 2, 20]);
    });
});
