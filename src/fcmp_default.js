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
    if (is_missing(a) || is_missing(b)) {
        return is_missing(a) - is_missing(b);
    }
    if (a < b) {
        return -1;
    }
    if (a > b) {
        return 1;
    }

    // Equal, or a text beside a number: it goes last for the same reason
    return Number.isNaN(Number(a)) - Number.isNaN(Number(b));
}

// undefined, null, NaN, an invalid date
function is_missing(value)
{
    return (value === undefined) || (value === null) || Number.isNaN((value instanceof Date) ? value.getTime() : value);
}

module.exports = fcmp_default;
