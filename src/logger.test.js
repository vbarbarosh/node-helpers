const assert = require('assert');
const logger = require('./logger');

describe('logger', function () {
    it('should print one line, with the tags in front', function () {
        assert.strictEqual(print('hey'), 'hey');
        assert.strictEqual(print('  [tag][ tag two ]hey\n[not a tag] hey  '), '[tag][ tag two ] hey\\n[not a tag] hey');
        assert.strictEqual(print({a: 1}), '{"a":1}');
    });
    it('should not cut a message off at a line separator', function () {
        assert.strictEqual(print('a\u2028b'), 'a\\u2028b');
        assert.strictEqual(print('[t] one\u2029two'), '[t] one\\u2029two');
        assert.strictEqual(print({a: 'x\u2028y'}), '{"a":"x\\u2028y"}');
    });
    it('should not slow down on a long run of blanks after "["', function () {
        this.timeout(2000);
        const message = `[${' '.repeat(100000)}x`;
        assert.strictEqual(print(message), message);
    });
});

function print(message)
{
    let line;

    const {log} = console;
    console.log = function (v) {
        line = v;
    };
    try {
        logger()(message);
    }
    finally {
        console.log = log;
    }
    return line;
}
