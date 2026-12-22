const assert = require('assert');
const date_add_seconds = require('./date_add_seconds');

// In New York 01:00 to 02:00 comes twice on 2026/11/01, the second time from 06:00
// UTC on, and 02:00 to 03:00 is left out on 2026/03/08, at 07:00 UTC
const items = [
    ['2026-07-06T12:00:10.000Z', 30, '2026-07-06T12:00:40.000Z'],
    ['2026-07-06T12:00:10.000Z', -30, '2026-07-06T11:59:40.000Z'],
    ['2026-07-06T12:00:10.000Z', '5', '2026-07-06T12:00:15.000Z'],
    ['2026-07-06T12:00:10.000Z', 0.5, '2026-07-06T12:00:10.500Z'],
    ['1970-01-01T00:00:00.000Z', 2.01, '1970-01-01T00:00:02.010Z'],
    ['2026-11-01T06:30:00.000Z', 30, '2026-11-01T06:30:30.000Z'],
];

describe('date_add_seconds', function () {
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

    for (const [input, seconds, expected] of items) {
        it(`${input} + ${JSON.stringify(seconds)} → ${expected}`, function () {
            const date = new Date(input);
            assert.strictEqual(date_add_seconds(date, seconds), date);
            assert.strictEqual(date.toISOString(), expected);
        });
    }

    for (const seconds of [undefined, NaN, Infinity, '5 seconds', {}]) {
        it(`should refuse ${seconds} and leave the date alone`, function () {
            const date = new Date('2026-07-06T12:00:00.000Z');
            assert.throws(() => date_add_seconds(date, seconds), {message: 'The amount of time should be a finite number.'});
            assert.strictEqual(date.toISOString(), '2026-07-06T12:00:00.000Z');
        });
    }
});
