const fcmp_default = require('./fcmp_default');

function fcmp_tuples(a, b, fcmp = fcmp_default)
{
    const end = Math.min(a.length, b.length);
    for (let i = 0; i < end; ++i) {
        const tmp = fcmp(a[i], b[i]);
        if (tmp) {
            return tmp;
        }
    }
    // Equal so far: were a shorter one equal to every longer one, [1, 2] and
    // [1, 3] would stay in any order around [1]
    return a.length - b.length;
}

module.exports = fcmp_tuples;
