const assert = require('assert');
const date_add_hours = require('./date_add_hours');

// In New York 01:00 to 02:00 comes twice on 2026/11/01, the second time from 06:00
// UTC on, and 02:00 to 03:00 is left out on 2026/03/08, at 07:00 UTC
const items = [
    ['2026-07-06T23:30:00.000Z', 2, '2026-07-07T01:30:00.000Z'],
    ['2026-07-06T23:30:00.000Z', -2, '2026-07-06T21:30:00.000Z'],
    ['2026-07-06T23:30:00.000Z', '5', '2026-07-07T04:30:00.000Z'],
    ['2026-07-06T23:30:00.000Z', 1.5, '2026-07-07T01:00:00.000Z'],
    ['1970-01-01T00:00:00.000Z', 0.03, '1970-01-01T00:01:48.000Z'],
    ['2026-11-01T06:30:00.000Z', 0, '2026-11-01T06:30:00.000Z'],
    ['2026-10-31T12:00:00.000Z', 24, '2026-11-01T12:00:00.000Z'],
    ['2026-03-08T06:30:00.000Z', 1, '2026-03-08T07:30:00.000Z'],
];

describe('date_add_hours', function () {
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

    for (const [input, hours, expected] of items) {
        it(`${input} + ${JSON.stringify(hours)} → ${expected}`, function () {
            const date = new Date(input);
            assert.strictEqual(date_add_hours(date, hours), date);
            assert.strictEqual(date.toISOString(), expected);
        });
    }

    for (const hours of [undefined, NaN, Infinity, '5 hours', {}]) {
        it(`should refuse ${hours} and leave the date alone`, function () {
            const date = new Date('2026-07-06T12:00:00.000Z');
            assert.throws(() => date_add_hours(date, hours), {message: 'The amount of time should be a finite number.'});
            assert.strictEqual(date.toISOString(), '2026-07-06T12:00:00.000Z');
        });
    }
});
