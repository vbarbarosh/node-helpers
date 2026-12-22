const assert = require('assert');
const http = require('http');
const http_get_stream = require('./http_get_stream');
const wait_while = require('./wait_while');

describe('http_get_stream', function () {
    let base, refused, server;

    before(function (done) {
        server = http.createServer(function (request, response) {
            switch (request.url) {
            case '/ok':
                response.setHeader('Content-Length', 11);
                response.end('hello world');
                break;
            case '/chunked':
                response.write('hello ');
                response.end('world');
                break;
            default:
                refused = request.socket;
                response.statusCode = 404;
                response.end('no such file');
                break;
            }
        });
        server.listen(0, '127.0.0.1', function () {
            base = `http://127.0.0.1:${server.address().port}`;
            done();
        });
    });

    after(function (done) {
        server.closeAllConnections();
        server.close(done);
    });

    it('should return the body as a stream with its headers and size', async function () {
        const rs = await http_get_stream(`${base}/ok`);
        assert.strictEqual(rs.headers['content-length'], '11');
        assert.strictEqual(rs.total, 11);
        assert.strictEqual(String(Buffer.concat(await rs.toArray())), 'hello world');
    });
    it('should return null as the size when the server does not send it', async function () {
        const rs = await http_get_stream(`${base}/chunked`);
        assert.strictEqual(rs.total, null);
        assert.strictEqual(String(Buffer.concat(await rs.toArray())), 'hello world');
    });
    it('should close the connection when the server answers with an error', async function () {
        await assert.rejects(http_get_stream(`${base}/404`), /404/);
        await wait_while(() => !refused.destroyed);
    });
});
