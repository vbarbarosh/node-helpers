const EventEmitter = require('events');
const assert = require('assert');
const axios = require('axios');
const express = require('express');
const fs = require('fs');
const fs_path_resolve = require('./fs_path_resolve');
const fs_path_tempdir = require('./fs_path_tempdir');
const fs_rmrf = require('./fs_rmrf');
const http_stream_range = require('./http_stream_range');
const net = require('net');

describe('http_stream_range', function () {
    // 3,000,000 is deliberately not a multiple of the internal 2 MiB buffer:
    // the second read returns a short chunk, which used to come back padded
    // with garbage up to the full buffer size.
    const content = Buffer.alloc(3000000);
    for (let i = 0; i < content.length; ++i) {
        content[i] = i % 251;
    }

    let base, dir, server;

    before(function (done) {
        dir = fs.mkdtempSync(fs_path_resolve(fs_path_tempdir(), 'vbtemp'));
        const file = fs_path_resolve(dir, 'data.bin');
        fs.writeFileSync(file, content);
        const app = express();
        app.get('/file', (req, res) => http_stream_range(req, res, file));
        server = app.listen(0, function () {
            base = `http://127.0.0.1:${server.address().port}`;
            done();
        });
    });

    after(async function () {
        await new Promise(resolve => server.close(resolve));
        await fs_rmrf(dir);
    });

    it('should stream the whole file', async function () {
        const res = await axios.get(`${base}/file`, {responseType: 'arraybuffer'});
        assert.strictEqual(res.status, 200);
        assert.strictEqual(res.headers['content-length'], String(content.length));
        assert(content.equals(Buffer.from(res.data)));
    });
    it('should serve a range', async function () {
        const res = await axios.get(`${base}/file`, {responseType: 'arraybuffer', headers: {Range: 'bytes=10-49'}});
        assert.strictEqual(res.status, 206);
        assert.strictEqual(res.headers['content-range'], `bytes 10-49/${content.length}`);
        assert.strictEqual(res.headers['content-length'], '40');
        assert(content.subarray(10, 50).equals(Buffer.from(res.data)));
    });
    it('should serve a range spanning the internal buffer boundary', async function () {
        const res = await axios.get(`${base}/file`, {responseType: 'arraybuffer', headers: {Range: 'bytes=2097000-2247000'}});
        assert.strictEqual(res.status, 206);
        assert.strictEqual(res.headers['content-length'], '150001');
        assert(content.subarray(2097000, 2247001).equals(Buffer.from(res.data)));
    });
    it('should serve an open-ended range', async function () {
        const res = await axios.get(`${base}/file`, {responseType: 'arraybuffer', headers: {Range: 'bytes=2999900-'}});
        assert.strictEqual(res.status, 206);
        assert.strictEqual(res.headers['content-range'], `bytes 2999900-2999999/${content.length}`);
        assert(content.subarray(2999900).equals(Buffer.from(res.data)));
    });
    it('should serve a suffix range', async function () {
        const res = await axios.get(`${base}/file`, {responseType: 'arraybuffer', headers: {Range: 'bytes=-100'}});
        assert.strictEqual(res.status, 206);
        assert.strictEqual(res.headers['content-range'], `bytes 2999900-2999999/${content.length}`);
        assert(content.subarray(2999900).equals(Buffer.from(res.data)));
    });
    it('should respond to HEAD with Content-Length and no body', async function () {
        const res = await axios.head(`${base}/file`);
        assert.strictEqual(res.status, 200);
        assert.strictEqual(res.headers['content-length'], String(content.length));
    });
    it('should send a Content-Disposition with filename* for a non-ASCII basename', async function () {
        const file = fs_path_resolve(dir, 'файл.bin');
        fs.writeFileSync(file, 'abc');
        const app = express();
        app.get('/file', (req, res) => http_stream_range(req, res, file));
        const server2 = app.listen(0);
        try {
            const res = await axios.head(`http://127.0.0.1:${server2.address().port}/file`);
            assert.strictEqual(res.status, 200);
            assert.strictEqual(res.headers['content-disposition'], `inline; filename="????.bin"; filename*=UTF-8''%D1%84%D0%B0%D0%B9%D0%BB.bin;`);
        }
        finally {
            await new Promise(resolve => server2.close(resolve));
        }
    });
    it('should send a Content-Disposition with control characters encoded', async function () {
        const file = fs_path_resolve(dir, 'a\rb\x01c.bin');
        fs.writeFileSync(file, 'abc');
        const app = express();
        app.get('/file', (req, res) => http_stream_range(req, res, file));
        const server2 = app.listen(0);
        try {
            const res = await axios.head(`http://127.0.0.1:${server2.address().port}/file`);
            assert.strictEqual(res.status, 200);
            assert.strictEqual(res.headers['content-disposition'], 'inline; filename="a%x0Db%x01c.bin";');
        }
        finally {
            await new Promise(resolve => server2.close(resolve));
        }
    });
    it('should send application/octet-stream for a name of an unknown type', async function () {
        const app = express();
        app.get('/:name', (req, res) => http_stream_range(req, res, fs_path_resolve(dir, req.params.name)));
        const server2 = app.listen(0);
        try {
            for (const name of ['a.unknown', 'README']) {
                fs.writeFileSync(fs_path_resolve(dir, name), '<script>alert(1)</script>');
                const url = `http://127.0.0.1:${server2.address().port}/${name}`;
                const get = await axios.get(url);
                const head = await axios.head(url);
                assert.strictEqual(get.headers['content-type'], 'application/octet-stream');
                assert.strictEqual(head.headers['content-type'], 'application/octet-stream');
            }
        }
        finally {
            await new Promise(resolve => server2.close(resolve));
        }
    });
    it('should advertise Accept-Ranges on GET and HEAD', async function () {
        const get = await axios.get(`${base}/file`, {responseType: 'arraybuffer'});
        const head = await axios.head(`${base}/file`);
        assert.strictEqual(get.headers['accept-ranges'], 'bytes');
        assert.strictEqual(head.headers['accept-ranges'], 'bytes');
    });
    it('should ignore a Range expression it cannot parse (RFC 7233)', async function () {
        const res = await axios.get(`${base}/file`, {responseType: 'arraybuffer', headers: {Range: 'items=0-9'}});
        assert.strictEqual(res.status, 200);
        assert(content.equals(Buffer.from(res.data)));
    });
    it('should respond 416 to an unsatisfiable range', async function () {
        const res = await axios.get(`${base}/file`, {headers: {Range: 'bytes=99999999-'}, validateStatus: () => true});
        assert.strictEqual(res.status, 416);
        assert.strictEqual(res.headers['content-range'], `bytes */${content.length}`);
    });
    it('should reject if the file is truncated while streaming', async function () {
        const file = fs_path_resolve(dir, 'truncated.bin');
        fs.writeFileSync(file, content);

        const req = Object.assign(new EventEmitter(), {
            headers: {},
            method: 'GET',
        });
        const res = Object.assign(new EventEmitter(), {
            end: function () {
                assert.fail('The response should not end successfully');
            },
            header: function () {},
            status: function () {},
            write: function () {
                fs.truncateSync(file, 0);
                return true;
            },
        });

        await assert.rejects(http_stream_range(req, res, file), function (error) {
            assert.strictEqual(error.code, 'ERR_HTTP_STREAM_RANGE_SHORT_READ');
            assert.match(error.message, /File ended at byte 2097152/);
            return true;
        });
    });
    it('should settle and close the file when the client is gone before the first write', async function () {
        const file = fs_path_resolve(dir, 'data.bin');
        const calls = [];
        const req = Object.assign(new EventEmitter(), {
            headers: {},
            method: 'GET',
        });
        // A response whose connection closed while the file was being sized
        // and opened: 'close' was emitted before anything listened for it,
        // and a write returns false with no 'drain' to follow
        const res = Object.assign(new EventEmitter(), {
            destroyed: true,
            end: () => calls.push('end'),
            header: function () {},
            status: function () {},
            write: function () {
                calls.push('write');
                return false;
            },
        });

        const fds = open_fds();
        const outcome = await Promise.race([
            http_stream_range(req, res, file).then(() => 'settled'),
            new Promise(resolve => setTimeout(resolve, 500, 'pending')),
        ]);
        assert.strictEqual(outcome, 'settled');
        assert.deepStrictEqual(calls, ['end']);
        assert.strictEqual(open_fds(), fds);
    });
    it('should settle and close the file when the response is destroyed by the time a write returns false', async function () {
        const file = fs_path_resolve(dir, 'data.bin');
        const calls = [];
        const req = Object.assign(new EventEmitter(), {
            headers: {},
            method: 'GET',
        });
        const res = Object.assign(new EventEmitter(), {
            destroyed: false,
            end: () => calls.push('end'),
            header: function () {},
            status: function () {},
            write: function () {
                calls.push('write');
                res.destroyed = true;
                return false;
            },
        });

        const fds = open_fds();
        const outcome = await Promise.race([
            http_stream_range(req, res, file).then(() => 'settled'),
            new Promise(resolve => setTimeout(resolve, 500, 'pending')),
        ]);
        assert.strictEqual(outcome, 'settled');
        assert.deepStrictEqual(calls, ['write', 'end']);
        assert.strictEqual(open_fds(), fds);
    });
    it('should settle every handler when clients disconnect right after their request', async function () {
        this.timeout(10000);

        const handlers = [];
        const app = express();
        app.get('/file', function (req, res) {
            const handler = http_stream_range(req, res, fs_path_resolve(dir, 'data.bin'));
            handlers.push(handler.then(() => 'settled', () => 'settled'));
            return handler;
        });
        const server2 = await new Promise(function (resolve) {
            const out = app.listen(0, () => resolve(out));
        });
        try {
            const fds = open_fds();
            const port = server2.address().port;
            await Promise.all(Array.from({length: 50}, function () {
                return new Promise(function (resolve) {
                    const socket = net.connect(port, '127.0.0.1');
                    socket.on('error', resolve);
                    socket.on('close', resolve);
                    socket.on('connect', function () {
                        socket.write('GET /file HTTP/1.1\r\nHost: x\r\n\r\n', () => socket.destroy());
                    });
                });
            }));
            // Every connection is closed on the server side as well
            while (await new Promise(resolve => server2.getConnections((error, n) => resolve(n)))) {
                await new Promise(resolve => setTimeout(resolve, 10));
            }
            const outcomes = await Promise.race([
                Promise.all(handlers),
                new Promise(resolve => setTimeout(resolve, 2000, 'pending')),
            ]);
            assert.notStrictEqual(outcomes, 'pending', `${handlers.length} handlers started and some never settled`);
            assert.strictEqual(open_fds(), fds);
        }
        finally {
            await new Promise(resolve => server2.close(resolve));
        }
    });
});

// Open file descriptors of this process, where the system exposes them
function open_fds()
{
    try {
        return fs.readdirSync('/proc/self/fd').length;
    }
    catch {
        return null;
    }
}
