const assert = require('assert');
const http = require('http');
const http_put_buffer = require('./http_put_buffer');

describe('http_put_buffer', function () {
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

    it('should send a buffer as plain bytes', async function () {
        const res = await http_put_buffer(url, Buffer.from('привет'));
        assert.deepStrictEqual(res, {method: 'PUT', type: 'application/octet-stream', body: 'привет'});
    });
    it('should send only the bytes of a part of a larger array', async function () {
        const bytes = new Uint8Array(Buffer.from('xxxxa,byyyy'));
        const res = await http_put_buffer(url, bytes.subarray(4, 7));
        assert.strictEqual(res.body, 'a,b');
    });
    it('should send the type given by the caller', async function () {
        const res = await http_put_buffer(url, Buffer.from('a,b'), {headers: {'content-type': 'text/csv'}});
        assert.strictEqual(res.type, 'text/csv');
    });
});
