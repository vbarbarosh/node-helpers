const array_min = require('./array_min');
const assert = require('assert');

describe('array_min', function () {
    it('should accept empty array', function () {
        assert.deepStrictEqual(array_min([]), null);
    });
    it('should handle basic input', function () {
        assert.deepStrictEqual(array_min([1, 1, 2, 2, 3, 3, 1]), 1);
        assert.deepStrictEqual(array_min([{x:2},{x:1}], v => v.x), {x: 1});
    });
    it('should skip NaN weights', function () {
        assert.deepStrictEqual(array_min([NaN, 5, 2]), 2);
        assert.deepStrictEqual(array_min([5, NaN, 2]), 2);
        assert.deepStrictEqual(array_min([NaN]), null);
    });
    it('should pass over an item with no weight, wherever it stands', function () {
        const best = {score: 2};
        const other = {score: 5};
        for (const score of [undefined, null, NaN, new Date(NaN)]) {
            const none = {score};
            for (const items of [[none, best, other], [best, none, other], [other, best, none]]) {
                assert.strictEqual(array_min(items, v => v.score), best);
            }
            assert.strictEqual(array_min([none], v => v.score), null);
        }
    });
    it('should handle strings', function () {
        const items = [
            {id: 1, time: '2025-08-08T05:03:13+00:00'},
            {id: 2, time: '2025-08-07T05:03:13+00:00'},
            {id: 3, time: '2025-08-06T05:03:13+00:00'},
        ];
        assert.deepStrictEqual(array_min(items, v => v.time), items[2]);
    });
});
