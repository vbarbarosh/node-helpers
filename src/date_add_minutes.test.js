const assert = require('assert');
const date_add_minutes = require('./date_add_minutes');

// In New York 01:00 to 02:00 comes twice on 2026/11/01, the second time from 06:00
// UTC on, and 02:00 to 03:00 is left out on 2026/03/08, at 07:00 UTC
const items = [
    ['2026-07-06T12:30:00.000Z', 45, '2026-07-06T13:15:00.000Z'],
    ['2026-07-06T12:30:00.000Z', -45, '2026-07-06T11:45:00.000Z'],
    ['2026-07-06T12:30:00.000Z', '5', '2026-07-06T12:35:00.000Z'],
    ['2026-07-06T12:30:00.000Z', 0.5, '2026-07-06T12:30:30.000Z'],
    ['2026-11-01T06:30:00.000Z', 10, '2026-11-01T06:40:00.000Z'],
    ['2026-11-01T05:30:00.000Z', 60, '2026-11-01T06:30:00.000Z'],
];

describe('date_add_minutes', function () {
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

    for (const [input, minutes, expected] of items) {
        it(`${input} + ${JSON.stringify(minutes)} → ${expected}`, function () {
            const date = new Date(input);
            assert.strictEqual(date_add_minutes(date, minutes), date);
            assert.strictEqual(date.toISOString(), expected);
        });
    }

    for (const minutes of [undefined, NaN, Infinity, '5 minutes', {}]) {
        it(`should refuse ${minutes} and leave the date alone`, function () {
            const date = new Date('2026-07-06T12:00:00.000Z');
            assert.throws(() => date_add_minutes(date, minutes), {message: 'The amount of time should be a finite number.'});
            assert.strictEqual(date.toISOString(), '2026-07-06T12:00:00.000Z');
        });
    }
});
