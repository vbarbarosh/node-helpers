const assert = require('assert');
const http = require('http');
const http_patch_json = require('./http_patch_json');
const stream = require('stream');

describe('http_patch_json', function () {
    let server;
    let url;

    before(function (done) {
        // Answers with what it has received
        server = http.createServer(async function (request, response) {
            const body = Buffer.concat(await request.toArray());
            response.setHeader('Content-Type', 'application/json');
            response.end(JSON.stringify({method: request.method, type: request.headers['content-type'], body: body.toString()}));
        });
        server.listen(0, '127.0.0.1', function () {
            url = `http://127.0.0.1:${server.address().port}`;
            done();
        });
    });

    after(function (done) {
        server.closeAllConnections();
        server.close(done);
    });

    const items = [
        {label: 'an object', body: {a: 'привет'}, expected: '{"a":"привет"}'},
        {label: 'a string with JSON', body: '{"a":1}', expected: '{"a":1}'},
        {label: 'any other string', body: 'raw string', expected: '"raw string"'},
        {label: 'a buffer with JSON', body: Buffer.from('{"a":1}'), expected: '{"a":1}'},
        {label: 'a part of an array', body: new Uint8Array(Buffer.from('xxxx{"a":1}yyyy')).subarray(4, 11), expected: '{"a":1}'},
        {label: 'an ArrayBuffer', body: new Uint8Array(Buffer.from('{"a":1}')).buffer, expected: '{"a":1}'},
        {label: 'a stream', body: stream.Readable.from(['{"a":1}']), expected: '{"a":1}'},
    ];
    for (const item of items) {
        it(`should send ${item.label} as JSON`, async function () {
            const res = await http_patch_json(url, item.body);
            assert.deepStrictEqual(res, {method: 'PATCH', type: 'application/json', body: item.expected});
        });
    }
    it('should send the type given by the caller', async function () {
        const res = await http_patch_json(url, '{"a":1}', {headers: {'content-type': 'application/ld+json'}});
        assert.strictEqual(res.type, 'application/ld+json');
    });
    it('should send no body when none is given', async function () {
        const res = await http_patch_json(url);
        assert.strictEqual(res.body, '');
    });
});
