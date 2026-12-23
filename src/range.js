const na = Symbol();

function range(begin, end = na, step = 1, limit = 1E6)
{
    if (end === na) {
        end = begin;
        begin = 0;
        step = 1;
    }

    // Numbers often come as text, and '1' + 1 is '11'
    begin = to_number(begin, 'begin');
    end = to_number(end, 'end');
    step = to_number(step, 'step');
    limit = to_number(limit, 'limit');
    if (!Number.isFinite(begin) || !Number.isFinite(step)) {
        throw new Error('[begin] and [step] should be finite.');
    }

    // step = 0 cannot make progress: an empty array, not `limit` copies of begin
    if (step === 0) {
        return [];
    }

    // Counted once: 0.1 added up ten times is a little less than 1, and would
    // let an eleventh item in
    let count = Math.ceil((end - begin)/step);

    // Whole numbers are exact. Decimals are rounded, the more the further from
    // zero: a last item no further from the end than that is the end itself. Nor
    // is it further than a part of the step, or a real item would go
    if (![begin, end, step].every(Number.isInteger)) {
        const gap = (end - begin) - (count - 1)*step;
        const rounding = 1E-12*Math.abs(end - begin) + Number.EPSILON*(Math.abs(begin) + Math.abs(end));
        if (Math.abs(gap) <= Math.min(rounding, Math.abs(step)/4)) {
            count -= 1;
        }
    }

    const out = [];
    for (let i = 0; i < count && i < limit; ++i) {
        out.push(begin + i*step);
    }
    return out;
}

// Number() makes 0 of '' and of null, parseFloat() makes 5 of '5px': a number is
// what both of them take for one
function to_number(value, name)
{
    if (Number.isNaN(Number(value)) || Number.isNaN(parseFloat(value))) {
        throw new Error(`[${name}] should be a number.`);
    }
    return Number(value);
}

module.exports = range;
