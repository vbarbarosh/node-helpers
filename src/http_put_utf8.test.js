const assert = require('assert');
const http = require('http');
const http_put_utf8 = require('./http_put_utf8');

describe('http_put_utf8', function () {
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

    it('should send a string as plain text in UTF-8', async function () {
        const res = await http_put_utf8(url, 'привет');
        assert.deepStrictEqual(res, {method: 'PUT', type: 'text/plain; charset=utf-8', body: 'привет'});
    });
    it('should send only the bytes of a part of a larger array', async function () {
        const bytes = new Uint8Array(Buffer.from('xxxxa,byyyy'));
        const res = await http_put_utf8(url, bytes.subarray(4, 7));
        assert.strictEqual(res.body, 'a,b');
    });
    it('should send the type given by the caller', async function () {
        const res = await http_put_utf8(url, 'a,b', {headers: {'content-type': 'text/csv'}});
        assert.strictEqual(res.type, 'text/csv');
    });
});
