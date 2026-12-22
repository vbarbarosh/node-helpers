const assert = require('assert');
const http = require('http');
const http_get_stream_range = require('./http_get_stream_range');
const http_range_parse = require('./http_range_parse');
const wait_while = require('./wait_while');
const zlib = require('zlib');

const BODY = Buffer.from('0123456789'.repeat(100)); // 1000 bytes
const BODY_GZIP = zlib.gzipSync(BODY);

describe('http_get_stream_range', function () {
    let base, refused, request_headers, server;

    before(function (done) {
        server = http.createServer(function (request, response) {
            request_headers = request.headers;
            switch (request.url) {
            case '/range': {
                if (!request.headers.range) {
                    response.writeHead(200, {'Content-Length': BODY.length});
                    response.end(BODY);
                    break;
                }
                let range;
                try {
                    range = http_range_parse(request.headers.range, BODY.length);
                }
                catch (error) {
                    response.writeHead(416, {'Content-Range': `bytes */${BODY.length}`});
                    response.end();
                    break;
                }
                const {first, last} = range;
                response.writeHead(206, {
                    'Content-Range': `bytes ${first}-${last}/${BODY.length}`,
                    'Content-Length': last - first + 1,
                });
                response.end(BODY.subarray(first, last + 1));
                break;
            }
            case '/gzip':
            case '/gzip-only': {
                // The first compresses for whoever takes it, the second has nothing else
                let body = BODY;
                if (request.url === '/gzip-only' || request.headers['accept-encoding'].includes('gzip')) {
                    body = BODY_GZIP;
                    response.setHeader('Content-Encoding', 'gzip');
                }
                const {first, last} = http_range_parse(request.headers.range, body.length);
                response.writeHead(206, {
                    'Content-Range': `bytes ${first}-${last}/${body.length}`,
                    'Content-Length': last - first + 1,
                });
                response.end(body.subarray(first, last + 1));
                break;
            }
            case '/chunked':
                // no Content-Length → Transfer-Encoding: chunked
                response.writeHead(200);
                response.write(BODY);
                response.end();
                break;
            case '/wrong-first':
                response.writeHead(206, {'Content-Range': `bytes 100-199/${BODY.length}`, 'Content-Length': 100});
                response.end(BODY.subarray(100, 200));
                break;
            default:
                refused = request.socket;
                response.writeHead(404);
                response.end();
                break;
            }
        });
        server.listen(0, function () {
            base = `http://127.0.0.1:${server.address().port}`;
            done();
        });
    });

    after(function (done) {
        server.closeAllConnections();
        server.close(done);
    });

    it('should return the requested range', async function () {
        const rs = await http_get_stream_range(`${base}/range`, 100, 199);
        assert.strictEqual(request_headers.range, 'bytes=100-199');
        assert.deepStrictEqual(rs.content_range, {type: 'bytes', first: 100, last: 199, total: 1000});
        assert.strictEqual(rs.total, 1000);
        assert.deepStrictEqual(await read_all(rs), BODY.subarray(100, 200));
    });
    it('should synthesize content_range from Content-Length when no range was requested', async function () {
        const rs = await http_get_stream_range(`${base}/range`);
        assert.strictEqual(request_headers.range, undefined);
        assert.deepStrictEqual(rs.content_range, {type: 'bytes', first: 0, last: 999, total: 1000});
        assert.deepStrictEqual(await read_all(rs), BODY);
    });
    it('should return an open-ended range', async function () {
        const rs = await http_get_stream_range(`${base}/range`, 500);
        assert.strictEqual(request_headers.range, 'bytes=500-');
        assert.deepStrictEqual(rs.content_range, {type: 'bytes', first: 500, last: 999, total: 1000});
        assert.deepStrictEqual(await read_all(rs), BODY.subarray(500));
    });
    it('should return a suffix range', async function () {
        const rs = await http_get_stream_range(`${base}/range`, undefined, 99);
        assert.strictEqual(request_headers.range, 'bytes=-99');
        assert.deepStrictEqual(rs.content_range, {type: 'bytes', first: 901, last: 999, total: 1000});
        assert.deepStrictEqual(await read_all(rs), BODY.subarray(901));
    });
    it('should merge options and preserve the computed Range header', async function () {
        const rs = await http_get_stream_range(`${base}/range`, 100, 199, {
            headers: {
                Range: 'bytes=0-0',
                'X-Test': 'yes',
            },
        });
        assert.strictEqual(request_headers.range, 'bytes=100-199');
        assert.strictEqual(request_headers['x-test'], 'yes');
        await read_all(rs);
    });
    it('should ask for the bytes of the file uncompressed', async function () {
        const rs = await http_get_stream_range(`${base}/gzip`, 100, 199);
        assert.strictEqual(request_headers['accept-encoding'], 'identity');
        assert.deepStrictEqual(rs.content_range, {type: 'bytes', first: 100, last: 199, total: 1000});
        assert.deepStrictEqual(await read_all(rs), BODY.subarray(100, 200));
    });
    it('should hand on the bytes of a compressed file as they are', async function () {
        for (const [url, options] of [['/gzip-only'], ['/gzip', {headers: {'accept-encoding': 'gzip'}}]]) {
            for (const [first, last] of [[0, 9], [10, 19]]) {
                const rs = await http_get_stream_range(`${base}${url}`, first, last, options);
                assert.strictEqual(rs.headers['content-encoding'], 'gzip');
                assert.strictEqual(rs.total, BODY_GZIP.length);
                assert.deepStrictEqual(await read_all(rs), BODY_GZIP.subarray(first, last + 1));
            }
        }
    });
    it('should reject an unsatisfiable range', async function () {
        await assert.rejects(http_get_stream_range(`${base}/range`, 1000), /416/);
    });
    it('should close the connection when the server answers with an error', async function () {
        await assert.rejects(http_get_stream_range(`${base}/404`, 0, 99), /404/);
        await wait_while(() => !refused.destroyed);
    });
    it('should accept a chunked 200 response with an unknown total', async function () {
        const rs = await http_get_stream_range(`${base}/chunked`);
        assert.deepStrictEqual(rs.content_range, {type: 'bytes', first: 0, last: null, total: null});
        assert.strictEqual(rs.total, null);
        assert.deepStrictEqual(await read_all(rs), BODY);
    });
    it('should accept a range clamped to the end of the resource', async function () {
        // `bytes=0-999999` of a 1000-byte file is `bytes 0-999/1000` (RFC 7233)
        const rs = await http_get_stream_range(`${base}/range`, 0, 999999);
        assert.deepStrictEqual(rs.content_range, {type: 'bytes', first: 0, last: 999, total: 1000});
        assert.deepStrictEqual(await read_all(rs), BODY);
    });
    it('should reject when the first byte differs from the requested one (even 0)', async function () {
        const rs = await http_get_stream_range(`${base}/wrong-first`, 0, 199);
        await assert.rejects(read_all(rs), /First byte/);
    });
    it('should reject when the last byte differs from the requested one', async function () {
        const rs = await http_get_stream_range(`${base}/wrong-first`, 100, 300);
        await assert.rejects(read_all(rs), /Last byte/);
    });
    it('should reject when the server ignores the requested range', async function () {
        const rs = await http_get_stream_range(`${base}/chunked`, 100, 199);
        await assert.rejects(read_all(rs), /First byte/);
    });
    it('should reject when the server ignores a suffix range with a chunked 200', async function () {
        const rs = await http_get_stream_range(`${base}/chunked`, undefined, 99);
        assert.strictEqual(request_headers.range, 'bytes=-99');
        await assert.rejects(read_all(rs), /ignored the requested suffix range/);
    });
});

async function read_all(rs)
{
    const chunks = [];
    for await (const chunk of rs) {
        chunks.push(chunk);
    }
    return Buffer.concat(chunks);
}
