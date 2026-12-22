const array_group_map = require('./array_group_map');
const assert = require('assert');

describe('array_group_map', function () {
    it('should accept empty array', function () {
        assert.deepStrictEqual(array_group_map([], v => v), {});
    });
    it('should group items by key', function () {
        const actual = array_group_map(['a1', 'b1', 'a2'], v => v[0]);
        assert.deepStrictEqual(actual, {a: {key: 'a', items: ['a1', 'a2']}, b: {key: 'b', items: ['b1']}});
    });
    it('should take the names of an object\'s own workings as keys', function () {
        for (const key of ['__proto__', 'constructor', 'toString']) {
            const actual = array_group_map([key, key], v => v);
            assert.deepStrictEqual(actual, Object.fromEntries([[key, {key, items: [key, key]}]]));
        }
    });
});
