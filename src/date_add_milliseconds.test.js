const assert = require('assert');
const date_add_milliseconds = require('./date_add_milliseconds');

// In New York 01:00 to 02:00 comes twice on 2026/11/01, the second time from 06:00
// UTC on, and 02:00 to 03:00 is left out on 2026/03/08, at 07:00 UTC
const items = [
    ['2026-07-06T12:00:00.000Z', 1500, '2026-07-06T12:00:01.500Z'],
    ['2026-07-06T12:00:00.000Z', -1, '2026-07-06T11:59:59.999Z'],
    ['2026-07-06T12:00:00.000Z', '5', '2026-07-06T12:00:00.005Z'],
    ['2026-11-01T06:30:00.000Z', 1, '2026-11-01T06:30:00.001Z'],
    ['2026-11-01T06:30:00.000Z', 0, '2026-11-01T06:30:00.000Z'],
];

describe('date_add_milliseconds', function () {
    const {TZ} = process.env;

    before(function () {
        process.env.TZ = 'America/New_York';
    });

    after(function () {
        delete process.env.TZ;
        if (TZ !== undefined) {
            process.env.TZ = TZ;
        }
    });

    for (const [input, milliseconds, expected] of items) {
        it(`${input} + ${JSON.stringify(milliseconds)} → ${expected}`, function () {
            const date = new Date(input);
            assert.strictEqual(date_add_milliseconds(date, milliseconds), date);
            assert.strictEqual(date.toISOString(), expected);
        });
    }

    for (const milliseconds of [undefined, NaN, Infinity, '5 milliseconds', {}]) {
        it(`should refuse ${milliseconds} and leave the date alone`, function () {
            const date = new Date('2026-07-06T12:00:00.000Z');
            assert.throws(() => date_add_milliseconds(date, milliseconds), {message: 'The amount of time should be a finite number.'});
            assert.strictEqual(date.toISOString(), '2026-07-06T12:00:00.000Z');
        });
    }
});
