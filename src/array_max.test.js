const array_max = require('./array_max');
const assert = require('assert');

describe('array_max', function () {
    it('should accept empty array', function () {
        assert.deepStrictEqual(array_max([]), null);
    });
    it('should handle basic input', function () {
        assert.deepStrictEqual(array_max([1, 1, 2, 2, 3, 3, 1]), 3);
        assert.deepStrictEqual(array_max([{x:1},{x:2}], v => v.x), {x: 2});
    });
    it('should skip NaN weights', function () {
        assert.deepStrictEqual(array_max([NaN, 5, 2]), 5);
        assert.deepStrictEqual(array_max([1, NaN, 5]), 5);
        assert.deepStrictEqual(array_max([NaN]), null);
    });
    it('should pass over an item with no weight, wherever it stands', function () {
        const best = {score: 5};
        const other = {score: 2};
        for (const score of [undefined, null, NaN, new Date(NaN)]) {
            const none = {score};
            for (const items of [[none, best, other], [best, none, other], [other, best, none]]) {
                assert.strictEqual(array_max(items, v => v.score), best);
            }
            assert.strictEqual(array_max([none], v => v.score), null);
        }
    });
    it('should handle strings', function () {
        const items = [
            {id: 1, time: '2025-08-08T05:03:13+00:00'},
            {id: 2, time: '2025-08-07T05:03:13+00:00'},
            {id: 3, time: '2025-08-06T05:03:13+00:00'},
        ];
        assert.deepStrictEqual(array_max(items, v => v.time), items[0]);
    });
});
