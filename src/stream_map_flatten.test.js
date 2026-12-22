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
        const rs = stream.Readable.from([1]).pipe(stream_map_flatten(function* () {
            while (made < 1000) {
                yield ++made;
            }
        }));
        let ahead = 0;
        for await (const v of rs) {
            ahead = Math.max(ahead, made - v);
            await new Promise(vv => setImmediate(vv));
        }
        assert.strictEqual(made, 1000);
        assert.ok(ahead <= rs.readableHighWaterMark, `${ahead} items ahead`);
    });
    it('should let a waiting generator end when its reader has gone', async function () {
        let ended = false;
        const rs = stream.Readable.from([1]).pipe(stream_map_flatten(function* () {
            yield* 'more than the reader has room for';
            ended = true;
        }));
        await waitcb(v => rs.once('readable', v));
        assert.strictEqual(ended, false);
        rs.destroy();
        await wait_while(() => !ended);
    });
    it('should drop null and undefined', async function () {
        const items = await stream.Readable.from([1, 2]).pipe(stream_map_flatten(v => [v, null, undefined, v*10])).toArray();
        assert.deepStrictEqual(items, [1, 10, 2, 20]);
    });
});
