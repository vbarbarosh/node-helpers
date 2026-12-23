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
        const text = (message instanceof Error) ? fm_error(message) : message;

        // For undefined, a function or a symbol there is no JSON
        const v = (typeof text === 'string') ? JSON.stringify(text.trim()).slice(1, -1) : String(json_stringify_safe(text, fm_value));

        // JSON leaves these two as they are, and for JavaScript they end a line
        const line = v.replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029');
        const [, a, m] = line.match(re);
        console.log(`${a} ${m}`.trim());
    };
    out.spawn = function () {
        throw new NotImplemented();
    };
    return out;
}

function fm_error(error)
{
    return String(error.stack || error);
}

// JSON makes `{}` of an error, and an axios error writes its request there, the
// login included: the value as it was before its `toJSON` is in `this`
function fm_value(key, value)
{
    const v = this[key];
    if (v instanceof Error) {
        return fm_error(v);
    }
    return (typeof v === 'bigint') ? String(v) : value;
}

module.exports = logger;
