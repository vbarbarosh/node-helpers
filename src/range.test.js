const assert = require('assert');
const range = require('./range');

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

    // Numbers given as text
    {args: ['1', '4', '1', 10], expected: [1,2,3]},
    {args: ['x', 4, 1, 10], expected: []},
];

describe('range', function () {
    cases.forEach(function (item, i) {
        it(`range #${i+1}: ${JSON.stringify(item)}`, function () {
            const actual = range(...item.args);
            assert.deepStrictEqual(actual, item.expected);
        })
    });
});
