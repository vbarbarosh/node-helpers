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
    return 0;
}

// undefined, null, NaN, an invalid date
function is_missing(value)
{
    if (value === undefined || value === null) {
        return true;
    }
    if (value instanceof Date) {
        return Number.isNaN(value.getTime());
    }
    return Number.isNaN(value);
}

module.exports = fcmp_default;
