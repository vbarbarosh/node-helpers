const fcmp_utf8_natural_bin = require('./fcmp_utf8_natural_bin');

// See fcmp_default.md
function fcmp_default(a, b)
{
    if (typeof a === 'string' && typeof b === 'string') {
        // Natural order: '2' < '10', 'file2' < 'file10'
        return fcmp_utf8_natural_bin(a, b);
    }
    // A missing value goes last. It is neither less nor greater than anything,
    // and calling it equal to everything leaves the others out of order
    if (is_missing(a)) {
        if (is_missing(b)) {
            return 0;
        }
        return 1;
    }
    if (is_missing(b)) {
        return -1;
    }
    if (a < b) {
        return -1;
    }
    if (a > b) {
        return 1;
    }
    if (a <= b) {
        return 0;
    }
    // 3 and 'n/a' are not even equal, and calling them so does the same harm:
    // what is no number goes after the numbers
    if (Number.isNaN(Number(a))) {
        return 1;
    }
    if (Number.isNaN(Number(b))) {
        return -1;
    }

    // Nor are 2n and '1.5': there is no BigInt for such a text
    if (typeof a === 'bigint') {
        return fcmp_default(a, Number(b));
    }
    return fcmp_default(Number(a), b);
}

// undefined, null, NaN, and an invalid date, be it a Date or one of a date library
function is_missing(value)
{
    if (value === undefined || value === null) {
        return true;
    }
    if (value instanceof Date) {
        return Number.isNaN(value.getTime());
    }
    if (typeof value !== 'object') {
        return Number.isNaN(value);
    }
    try {
        // Asked for its number once: `value <= value` would turn an array or a
        // Buffer into text, twice, in every comparison of a sort
        const number = value[Symbol.toPrimitive] ? value[Symbol.toPrimitive]('number') : value.valueOf();
        return (number === undefined) || Number.isNaN(number);
    }
    catch {
        return false; // it has a value, and refuses to be compared by it
    }
}

module.exports = fcmp_default;
