const na = Symbol();

function range(begin, end = na, step = 1, limit = 1E6)
{
    if (end === na) {
        return range(0, begin, 1, limit);
    }

    // Numbers often come as text, and '1' + 1 is '11'
    begin = Number(begin);
    end = Number(end);
    step = Number(step);

    // step = 0 cannot make progress: an empty array, not `limit` copies of begin
    if (step === 0) {
        return [];
    }

    // Counted once: 0.1 added up ten times is a little less than 1, and would
    // let an eleventh item in. The count may be that little too large itself
    const count = Math.ceil((end - begin)/step*(1 - 1E-12));

    const out = [];
    for (let i = 0; i < count && i < limit; ++i) {
        out.push(begin + i*step);
    }
    return out;
}

module.exports = range;
