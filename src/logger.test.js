const assert = require('assert');
const logger = require('./logger');
const {AxiosError} = require('axios');

describe('logger', function () {
    it('should print one line, with the tags in front', function () {
        assert.strictEqual(print('hey'), 'hey');
        assert.strictEqual(print('  [tag][ tag two ]hey\n[not a tag] hey  '), '[tag][ tag two ] hey\\n[not a tag] hey');
        assert.strictEqual(print({a: 1}), '{"a":1}');
    });
    it('should print an error as its stack, alone and inside an object', function () {
        const error = new Error('boom');
        assert.strictEqual(print(error), JSON.stringify(error.stack).slice(1, -1));
        assert.match(print(error), /^Error: boom\\n +at /);
        assert.strictEqual(print({uid: 'job_1', error}), JSON.stringify({uid: 'job_1', error: error.stack}));
        error.stack = undefined;
        assert.strictEqual(print(error), 'Error: boom');
    });
    it('should print the fields that an error has of its own, and its stack after them', function () {
        const error = Object.assign(new Error('boom'), {code: 3, body: {reason: 'gone'}});
        const expected = JSON.stringify({code: 3, body: {reason: 'gone'}, stack: error.stack});
        assert.strictEqual(print(error), expected);
        assert.strictEqual(print({uid: 'job_1', error}), `{"uid":"job_1","error":${expected}}`);
    });
    it('should print an error that leads back to itself', function () {
        const error = new Error('boom');
        error.data = {error};
        assert.strictEqual(print(error), JSON.stringify({data: {error: error.stack}, stack: error.stack}));
    });
    it('should not print the request of an axios error, which has the login', function () {
        const config = {headers: {Authorization: 'Bearer SECRET'}};
        const error = new AxiosError('boom', 'ERR_BAD_REQUEST', config, {auth: 'SECRET'}, {status: 401, config});
        assert.match(JSON.stringify(error), /SECRET/);
        assert.match(print(error), /"code":"ERR_BAD_REQUEST","status":401,"stack":"AxiosError: boom/);
        assert.doesNotMatch(print(error), /SECRET/);
        assert.doesNotMatch(print([{error}]), /SECRET/);
    });
    it('should print what JSON has no form for', function () {
        const circle = {name: 'job'};
        circle.self = circle;
        assert.strictEqual(print(circle), '{"name":"job","self":"[Circular ~]"}');
        assert.strictEqual(print({id: 12345678901234567890n}), '{"id":"12345678901234567890"}');
        assert.strictEqual(print(undefined), 'undefined');
        assert.strictEqual(print(function () {}), 'undefined');
    });
    it('should print a BigInt as the program wants it', function () {
        BigInt.prototype.toJSON = function () {
            return Number(this);
        };
        try {
            assert.strictEqual(print({id: 12n}), '{"id":12}');
        }
        finally {
            delete BigInt.prototype.toJSON;
        }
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
