const assert = require('assert');
const redis_connect = require('./redis_connect');
const sftp_connect = require('./sftp_connect');
const sftp_get_file_info = require('./sftp_get_file_info');
const sftp_get_stream_range = require('./sftp_get_stream_range');
const url_parse = require('./url_parse');
const util = require('util');

describe('url_parse', function () {
    it('should return what new URL does', function () {
        const url = 'redis://user:s%23cret@10.0.0.1:6379/0?a=1';
        assert.strictEqual(url_parse(url).href, new URL(url).href);
        assert.strictEqual(url_parse(new URL(url)).password, 's%23cret');
    });
    for (const url of ['redis://:s3cr#t@10.0.0.1:6379', 'tcp://:s3cret@not a host:6379', 'redis://:s3cr', 's3cret']) {
        it(`should not show an invalid url [${url}]`, function () {
            assert.throws(() => url_parse(url), check_error);
        });
    }
    for (const url of [undefined, null, '']) {
        it(`should say when there is no url at all [${util.inspect(url)}]`, function () {
            assert.throws(() => url_parse(url), {name: 'TypeError', message: `Invalid URL: ${url}`, code: 'ERR_INVALID_URL'});
        });
    }
    for (const fn of [redis_connect, sftp_connect, sftp_get_file_info, sftp_get_stream_range]) {
        it(`should keep the password out of the error of ${fn.name}`, async function () {
            await assert.rejects(fn('sftp://user:s3cr#t@10.0.0.1:22/file.csv', 0, 1), check_error);
        });
    }
});

function check_error(error)
{
    assert.strictEqual(error.name, 'TypeError');
    assert.strictEqual(error.code, 'ERR_INVALID_URL');
    assert.doesNotMatch(util.inspect(error, {showHidden: true}), /s3cr/);
    assert.doesNotMatch(JSON.stringify(error), /s3cr/);
    return true;
}
