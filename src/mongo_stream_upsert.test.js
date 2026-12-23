const assert = require('assert');
const mongo_stream_upsert = require('./mongo_stream_upsert');
const stream = require('stream');

describe('mongo_stream_upsert', function () {
    it('should upsert items via collection.bulkWrite', async function () {
        const calls = [];
        const collection = {bulkWrite: async operations => calls.push(operations)};
        await stream.promises.pipeline(
            stream.Readable.from([[{_id: 1, name: 'a'}]], {objectMode: true}),
            mongo_stream_upsert({collection}),
        );
        assert.deepStrictEqual(calls, [[{
            replaceOne: {
                filter: {_id: 1},
                replacement: {_id: 1, name: 'a'},
                upsert: true,
            },
        }]]);
    });
    it('should report an error from the last batch', async function () {
        // The rejection must land while final() is already waiting for
        // in-flight operations — a regression guard against checking
        // `errors` before that wait.
        const collection = {bulkWrite: () => new Promise((resolve, reject) => setTimeout(() => reject(new Error('boom')), 20))};
        await assert.rejects(stream.promises.pipeline(
            stream.Readable.from([[{_id: 1}]], {objectMode: true}),
            mongo_stream_upsert({collection}),
        ), /boom/);
    });
    it('should not hang when bulkWrite throws synchronously', async function () {
        const collection = {bulkWrite: () => { throw new Error('sync boom'); }};
        await assert.rejects(stream.promises.pipeline(
            stream.Readable.from([[{_id: 1}]], {objectMode: true}),
            mongo_stream_upsert({collection}),
        ), /sync boom/);
    });
    it('should reject when input is not an array', async function () {
        const collection = {bulkWrite: async () => {}};
        await assert.rejects(stream.promises.pipeline(
            stream.Readable.from([{_id: 1}], {objectMode: true}),
            mongo_stream_upsert({collection}),
        ), /An array of objects is expected/);
    });
    it('should reject a document without an _id, and write nothing of its chunk', async function () {
        const calls = [];
        const collection = {bulkWrite: async v => calls.push(v)};
        await assert.rejects(stream.promises.pipeline(
            stream.Readable.from([[{_id: null}, {name: 'a'}]]),
            mongo_stream_upsert({collection}),
        ), /An _id is expected in each document/);
        assert.deepStrictEqual(calls, []);
    });
    it('should upsert a document whose _id is null', async function () {
        const calls = [];
        const collection = {bulkWrite: async v => calls.push(v)};
        await stream.promises.pipeline(stream.Readable.from([[{_id: null, total: 5}]]), mongo_stream_upsert({collection}));
        assert.deepStrictEqual(calls, [[{replaceOne: {filter: {_id: null}, replacement: {_id: null, total: 5}, upsert: true}}]]);
    });
    [0, -1, NaN, Infinity, 1.5].forEach(function (concurrency) {
        it(`should reject invalid concurrency [${concurrency}]`, function () {
            assert.throws(() => mongo_stream_upsert({
                collection: {bulkWrite: async function () {}},
                concurrency,
            }), /\[concurrency] should be a positive integer/);
        });
    });
});
