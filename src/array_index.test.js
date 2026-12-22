const array_index = require('./array_index');
const assert = require('assert');

describe('array_index', function () {
    it('should accept empty array', function () {
        assert.deepStrictEqual(array_index([]), {});
    });
    it('should handle basic input', function () {
        const a = {uid: 'a'};
        const b = {uid: 'b'};
        const c = {uid: 'c'};
        assert.deepStrictEqual(array_index([a, b, c], v => v.uid), {a, b, c});
    });
    it('should take the names of an object\'s own workings as keys', function () {
        for (const uid of ['__proto__', 'constructor', 'toString']) {
            const item = {uid};
            assert.deepStrictEqual(array_index([item], v => v.uid), Object.fromEntries([[uid, item]]));
        }
    });
});
