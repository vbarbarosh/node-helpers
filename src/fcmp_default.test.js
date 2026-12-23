const assert = require('assert');
const fcmp_default = require('./fcmp_default');
const {inspect} = require('util');

const items = [
    // [a, b, expected sign]
    [1, 2, -1],
    [2, 1, 1],
    [1, 1, 0],
    [-1, 1, -1],
    [1.5, 1.25, 1],
    ['a', 'b', -1],
    ['b', 'a', 1],
    ['a', 'a', 0],
    ['a', 'ab', -1],
    ['9', '10', -1], // natural order: digit chunks compare by value
    ['2', '10', -1],
    ['file2', 'file10', -1],
    ['2', '02', -1], // equal value → fewer leading zeros first, see fcmp_default.md
    ['README.md', 'package.json', -1], // non-digit chunks keep code-unit order: uppercase first
    ['9'.repeat(30), '1' + '0'.repeat(30), -1], // digit runs beyond Number.MAX_SAFE_INTEGER
];

// As moment and dayjs have it: no Date, and its value is NaN
const invalid_date = {
    valueOf: function () {
        return NaN;
    },
};

describe('fcmp_default', function () {
    items.forEach(function ([a, b, expected]) {
        it(`${JSON.stringify(a)} vs ${JSON.stringify(b)} → ${expected}`, function () {
            assert.strictEqual(Math.sign(fcmp_default(a, b)), expected);
        });
    });
    it('should sort numbers numerically (unlike the default [].sort)', function () {
        assert.deepStrictEqual([10, 9, 1, 2].sort(fcmp_default), [1, 2, 9, 10]);
    });
    it('should sort strings in ascending order', function () {
        assert.deepStrictEqual(['banana', 'apple', 'cherry'].sort(fcmp_default), ['apple', 'banana', 'cherry']);
    });
    it('should sort digit-bearing strings naturally', function () {
        assert.deepStrictEqual(['file10', 'file2', 'file1'].sort(fcmp_default), ['file1', 'file2', 'file10']);
    });
    it('should produce the canonical order', function () {
        assert.deepStrictEqual(['999', '22', '15', '10', '3', '2', '1'].sort(fcmp_default), ['1', '2', '3', '10', '15', '22', '999']);
        assert.deepStrictEqual([999, 22, 15, 10, 3, 2, 1].sort(fcmp_default), [1, 2, 3, 10, 15, 22, 999]);
        assert.deepStrictEqual(['ccc', 'bbb', 'aaa', 'CCC', 'BBB', 'AAA'].sort(fcmp_default), ['AAA', 'BBB', 'CCC', 'aaa', 'bbb', 'ccc']);
        assert.deepStrictEqual(['readme.md', 'README.md'].sort(fcmp_default), ['README.md', 'readme.md']);
        assert.deepStrictEqual(['a10', 'a2', 'A20', 'A3'].sort(fcmp_default), ['A3', 'A20', 'a2', 'a10']);
    });
    it('should put a missing value last, wherever it stands', function () {
        for (const missing of [undefined, null, NaN, new Date(NaN), invalid_date, new Number(NaN)]) {
            for (const [a, b] of [[-1, 1], ['a', 'b'], [new Date(1), new Date(2)], [1n, 2n]]) {
                for (const values of permutations(a, b, missing)) {
                    // In objects: sort() itself puts a bare undefined last
                    const actual = values.map(v => ({v})).sort(fcmp_v);
                    assert.deepStrictEqual(actual, [{v: a}, {v: b}, {v: missing}]);
                }
            }
        }
        assert.strictEqual(fcmp_default(undefined, null), 0);
        assert.strictEqual(fcmp_default(NaN, NaN), 0);
        assert.strictEqual(fcmp_default(invalid_date, invalid_date), 0);
        assert.strictEqual(fcmp_default(invalid_date, new Date(NaN)), 0);
    });
    it('should take an object for missing by the value a comparison sees', function () {
        const objects = [
            {[Symbol.toPrimitive]: v => (v === 'number') ? NaN : 'text'},
            {valueOf: () => undefined},
        ];
        for (const object of objects) {
            assert.strictEqual(fcmp_default(object, undefined), 0);
            assert.strictEqual(fcmp_default(object, object), 0);
            assert.strictEqual(fcmp_default(object, 1), 1);
        }
    });
    it('should put a value that refuses to be compared before a missing one', function () {
        const value = {
            valueOf: function () {
                throw new TypeError('Do not use valueOf');
            },
        };
        assert.strictEqual(fcmp_default(value, undefined), -1);
        assert.strictEqual(fcmp_default(undefined, value), 1);
    });
    it('should ask an object for its number once, and never for its text', function () {
        let numbers = 0;
        let texts = 0;

        // As with an array or a Buffer, whose value is the object itself
        const value = {
            valueOf: function () {
                numbers++;
                return this;
            },
            toString: function () {
                texts++;
                return 'text';
            },
        };
        assert.strictEqual(fcmp_default(value, undefined), -1);
        assert.deepStrictEqual({numbers, texts}, {numbers: 1, texts: 0});
    });
    it('should put a text after the numbers, wherever it stands', function () {
        for (const text of ['n/a', '-', 'file2', '1,5']) {
            for (const [a, b] of [[-1, 1], [1n, 2n], [false, true], [new Date(1), new Date(2)]]) {
                for (const values of permutations(a, b, text)) {
                    assert.deepStrictEqual(values.sort(fcmp_default), [a, b, text]);
                }
            }
        }
    });
    it('should compare a text that is a number by its value', function () {
        for (const values of permutations(8, '9', 10)) {
            assert.deepStrictEqual(values.sort(fcmp_default), [8, '9', 10]);
        }
        assert.strictEqual(fcmp_default(1, '1'), 0);

        // < and > say nothing about a BigInt and a text that is no whole number
        for (const text of ['1.5', '15e-1', ' 1.5 ']) {
            for (const values of permutations(1n, text, 2n)) {
                assert.deepStrictEqual(values.sort(fcmp_default), [1n, text, 2n]);
            }
        }
        assert.deepStrictEqual([3n, '1e3', 1001n, 'Infinity', 999n].sort(fcmp_default), [3n, 999n, '1e3', 1001n, 'Infinity']);
        assert.strictEqual(fcmp_default(2n, '2.0'), 0);
    });
    it('should be an order: no two or three values contradict each other', function () {
        const missing = [undefined, null, NaN, new Date(NaN), invalid_date, new Number(NaN)];
        assert_order([-1, 0, 1.5, 2n, true, new Date(5), Infinity, 'n/a', '-', 'file2', 'file10', {}, ...missing]);

        // Texts that are numbers have a list of their own, see fcmp_default.md
        assert_order([-1, 0, 1n, 1.25, '1.5', 2, 3n, 999n, '1e3', 1001n, Infinity, ...missing]);
    });
});

function assert_order(values)
{
    for (const a of values) {
        for (const b of values) {
            assert.strictEqual(Math.sign(fcmp_default(a, b)) + Math.sign(fcmp_default(b, a)), 0, inspect([a, b]));
            for (const c of values) {
                if ((fcmp_default(a, b) <= 0) && (fcmp_default(b, c) <= 0)) {
                    assert.ok(fcmp_default(a, c) <= 0, inspect([a, b, c]));
                }
            }
        }
    }
}

function fcmp_v(a, b)
{
    return fcmp_default(a.v, b.v);
}

function permutations(a, b, c)
{
    return [[a, b, c], [a, c, b], [b, a, c], [b, c, a], [c, a, b], [c, b, a]];
}
