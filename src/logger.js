const NotImplemented = require('./errors/NotImplemented');
const json_stringify_safe = require('./json_stringify_safe');

// grep_cle1grnu10000tu72diepbfet
const re = /^((?:\[[^\]]*\])*)\s*(.*)$/m;

/**
 * log = logger();
 * log('hey');
 * log('[tag] heyhey');
 */
function logger(options = {})
{
    function out(message) {
        const seen = new Set();
        const text = (message instanceof Error) ? fm_error(message, seen) : message;

        // For undefined, a function or a symbol there is no JSON
        const v = (typeof text === 'string') ? JSON.stringify(text.trim()).slice(1, -1) : String(json_stringify_safe(text, fm_value));

        // JSON leaves these two as they are, and for JavaScript they end a line
        const line = v.replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029');
        const [, a, m] = line.match(re);
        console.log(`${a} ${m}`.trim());

        // An axios error writes its request in its `toJSON`, the login included: the
        // value as it was before that is in `this`
        function fm_value(key, value) {
            if (this[key] instanceof Error) {
                return fm_error(this[key], seen);
            }
            return (typeof value === 'bigint') ? String(value) : value;
        }
    };
    out.spawn = function () {
        throw new NotImplemented();
    };
    return out;
}

// The stack, after the fields of its own when the error has some: these once, for
// an error may lead back to itself
function fm_error(error, seen)
{
    const stack = String(error.stack || error);
    if (seen.has(error) || (Object.keys(error).length === 0)) {
        return stack;
    }
    seen.add(error);

    // Where an axios error holds its request, with the login: JSON leaves these out
    return {...error, config: undefined, request: undefined, response: undefined, stack};
}

module.exports = logger;
