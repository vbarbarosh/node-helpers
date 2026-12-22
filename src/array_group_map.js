/**
 * Group items by common key and return an object of items grouped by key.
 *
 * @param array
 * @param read
 * @returns {{}}
 */
function array_group_map(array, read)
{
    // Filled without a prototype: there `constructor` and `__proto__` are keys
    // like any other
    const out = Object.create(null);
    array.forEach(function (item) {
        const key = read(item);
        out[key] = out[key] || {key, items: []};
        out[key].items.push(item);
    });
    Object.setPrototypeOf(out, Object.prototype);
    return out;
}

module.exports = array_group_map;
