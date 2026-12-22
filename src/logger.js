const NotImplemented = require('./errors/NotImplemented');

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
        const v = typeof message === 'string' ? JSON.stringify(message.trim()).slice(1, -1) : JSON.stringify(message);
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

module.exports = logger;
