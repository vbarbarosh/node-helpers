const assert = require('assert');
const range = require('./range');
const {inspect} = require('util');

const cases = [
    // 1-argument: (stop)
    {args: [10], expected: [0,1,2,3,4,5,6,7,8,9]},
    {args: [-10], expected: []}, // 💎 Consider non-standard semantics: range(-5) -> [0,-1,-2,-3,-4]

    // 2-arguments: (start, stop)
    {args: [3, 7], expected: [3,4,5,6]},
    {args: [0, 0], expected: []},
    {args: [5, 3], expected: []}, // positive direction, start > stop → empty

    // 3-arguments: (start, stop, step)
    {args: [3, 10, 2], expected: [3,5,7,9]},
    {args: [3, 10, 3], expected: [3,6,9]},

    // Negative step
    {args: [10, 3, -2], expected: [10,8,6,4]},
    {args: [10, 3, -3], expected: [10,7,4]},

    // Negative step but no progression
    {args: [3, 10, -1], expected: []}, // step direction does not match range

    // Step = 1 edge
    {args: [5, 5, 1], expected: []},
    {args: [5, 6, 1], expected: [5]},

    // Step = -1 edge
    {args: [5, 5, -1], expected: []},
    {args: [6, 5, -1], expected: [6]},

    // Step = 0 never makes progress (used to produce `limit` copies of start;
    // the small limit keeps the failure diff readable if that ever regresses)
    {args: [0, 5, 0, 10], expected: []},
    {args: [5, 0, 0, 10], expected: []},

    // Output is capped at `limit` items
    {args: [0, 10, 1, 3], expected: [0,1,2]},
    {args: [0, Infinity, 1, 3], expected: [0,1,2]},

    // Decimal step: the stop stays out, whatever 0.1 adds up to
    {args: [0, 1, 0.25], expected: [0,0.25,0.5,0.75]},
    {args: [0, 0.3, 0.1], expected: [0,0.1,0.2]},
    {args: [0, 0.8, 0.1], expected: [0,0.1,0.2,3*0.1,0.4,0.5,6*0.1,7*0.1]},
    {args: [0.3, 0, -0.1], expected: [0.3,0.3 - 0.1,0.3 - 0.2]},

    // The same far from zero, where decimals are rounded more
    {args: [10000, 10000.1, 0.1], expected: [10000]},
    {args: [1700000000, 1700000000.3, 0.1], expected: [1700000000,1700000000.1,1700000000.2]},
    {args: [1000000.3, 1000000, -0.1], expected: [1000000.3,1000000.3 - 0.1,1000000.3 - 0.2]},

    // Far from zero there are few numbers, and a step may be as small as the rounding
    {args: [1E15, 1E15 + 1, 0.25], expected: [1E15,1E15 + 0.25,1E15 + 0.5,1E15 + 0.75]},
    {args: [3E15 + 2, 3E15, -0.5], expected: [3E15 + 2,3E15 + 1.5,3E15 + 1,3E15 + 0.5]},
    {args: [1.7E12, 1.7E12 + 0.0025, 0.001], expected: [1.7E12,1.7E12 + 0.001,1.7E12 + 0.002]},

    // Whole numbers are exact: the last byte of a file is in a part of its own
    {args: [0, 2E13 + 1, 1E13], expected: [0,1E13,2E13]},

    // Numbers given as text
    {args: ['1', '4', '1', 10], expected: [1,2,3]},
    {args: ['1', '4', '1', '2'], expected: [1,2]},
];

const cases_wrong = [
    {args: ['x', 4], message: '[begin] should be a number.'},
    {args: ['', 3], message: '[begin] should be a number.'},
    {args: [null, 3], message: '[begin] should be a number.'},
    {args: [undefined], message: '[end] should be a number.'},
    {args: [], message: '[end] should be a number.'},
    {args: [0, true], message: '[end] should be a number.'},
    {args: [new Date(2)], message: '[end] should be a number.'},
    {args: ['x'], message: '[end] should be a number.'},
    {args: [0, null], message: '[end] should be a number.'},
    {args: [0, '5px'], message: '[end] should be a number.'},
    {args: [0, NaN], message: '[end] should be a number.'},
    {args: [0, 3, ''], message: '[step] should be a number.'},
    {args: [0, 3, 1, 'x'], message: '[limit] should be a number.'},
    {args: [-Infinity, 0, 1, 3], message: '[begin] and [step] should be finite.'},
    {args: [0, 3, Infinity], message: '[begin] and [step] should be finite.'},
];

describe('range', function () {
    cases.forEach(function (item, i) {
        it(`range #${i+1}: ${JSON.stringify(item)}`, function () {
            const actual = range(...item.args);
            assert.deepStrictEqual(actual, item.expected);
        })
    });

    for (const {args, message} of cases_wrong) {
        it(`should refuse ${inspect(args)}`, function () {
            assert.throws(() => range(...args), {message});
        });
    }

    it('should never have the stop in the list, near zero and far from it', function () {
        const wrong = [];
        for (const start of [0, 1, 1000, 10000, 1000000, 1700000000]) {
            for (const scale of [10, 100]) {
                for (let n = 1; n <= 200; ++n) {
                    // Divided once: the closest number there is to such a decimal
                    const stop = (start*scale + n)/scale;
                    const up = range(start, stop, 1/scale);
                    const down = range(stop, start, -1/scale);
                    if (up.length !== n || down.length !== n || up.at(-1) >= stop || down.at(-1) <= start) {
                        wrong.push([start, stop, 1/scale]);
                    }
                }
            }
        }
        assert.deepStrictEqual(wrong, []);
    });

    it('should have the last item when the stop is half a step past it', function () {
        const wrong = [];
        for (const start of [0, 1000, 1700000000, 1700000000000, 1E14, 1E15]) {
            for (const step of [0.25, 0.5, 1.5, 2.5]) {
                for (let n = 1; n <= 200; ++n) {
                    const stop = start + (n - 0.5)*step;
                    if ((range(start, stop, step).length !== n) || (range(-start, -stop, -step).length !== n)) {
                        wrong.push([start, stop, step]);
                    }
                }
            }
        }
        assert.deepStrictEqual(wrong, []);
    });

    it('should leave a stop out that was added up', function () {
        let stop = 0;

        const actual = [];
        const expected = [];
        for (let n = 1; n <= 1000; ++n) {
            stop += 0.1;
            actual.push(range(0, stop, 0.1).length);
            expected.push(n);
        }
        assert.deepStrictEqual(actual, expected);
    });
});
