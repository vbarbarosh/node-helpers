const identity = require('./identity');

/**
 * Usage:
 *     array_index(items, v => v.name)
 *
 * Seems, there is a native way to do it:
 *     Object.fromEntries(items.map(v => [v.name, v]));
 */
function array_index(array, read = identity)
{
    // Filled without a prototype: there `__proto__` is a key like any other
    const out = Object.create(null);
    array.forEach(v => out[read(v)] = v);
    Object.setPrototypeOf(out, Object.prototype);
    return out;
}

module.exports = array_index;
