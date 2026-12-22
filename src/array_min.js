const identity = require('./identity');

/**
 * Returns the first element in the array with the minimal weight
 */
function array_min(array, read = identity)
{
    let out = null;
    let min = null;
    let seeded = false;
    array.forEach(function (item) {
        const weight = read(item);
        // An item with no weight is passed over: undefined and NaN compare false
        // with everything, so as the first one it would win over all others
        if (is_missing(weight)) {
            return;
        }
        if (!seeded || min > weight) {
            seeded = true;
            min = weight;
            out = item;
        }
    });
    return out;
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

module.exports = array_min;
