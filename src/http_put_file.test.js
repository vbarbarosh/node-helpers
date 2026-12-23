const assert = require('assert');
const child_process = require('child_process');
const fs = require('fs');
const fs_path_join = require('./fs_path_join');
const fs_tempdir = require('./fs_tempdir');
const http = require('http');
const http_put_file = require('./http_put_file');
const stream = require('stream');
const wait_while = require('./wait_while');

describe('http_put_file', function () {
    let server;
    let base;
    let refused;

    const urls = [];
    before(async function () {
        server = http.createServer(function (request, response) {
            const started_at = Date.now();
            urls.push(request.url);
            switch (request.url) {
            case '/refused':
                // Answers after the first bytes and reads no further
                refused = request;
                request.once('data', function () {
                    request.pause();
                    response.writeHead(403, 'Forbidden');
                    response.end('expired');
                });
                return;
            case '/early':
                // The same with a 200, and it reads on
                request.once('data', () => response.end('enough'));
                return;
            case '/reset':
                request.once('data', () => request.socket.destroy());
                return;
            case '/never-reads':
                return;
            case '/never-answers':
                request.resume();
                return;
            case '/half-an-answer':
                request.resume();
                response.writeHead(200, {'Content-Length': 10});
                response.write('12345');
                return;
            case '/quiet':
                // Reads all of it, and nothing moves for a while before the answer
                request.resume();
                request.on('end', () => setTimeout(() => response.end('late'), 300));
                return;
            case '/slow':
                // Reads for 1.5 s, with pauses
                request.on('data', function () {
                    if (Date.now() - started_at < 1500) {
                        request.pause();
                        setTimeout(() => request.resume(), 100);
                    }
                });
                request.on('end', () => response.end('late'));
                return;
            }
            const chunks = [];
            request.on('data', chunk => chunks.push(chunk));
            request.on('end', function () {
                switch (request.url) {
                case '/200':
                    response.writeHead(200);
                    response.end(Buffer.concat(chunks));
                    break;
                case '/201':
                    response.writeHead(201);
                    response.end('created');
                    break;
                case '/204':
                    response.writeHead(204);
                    response.end();
                    break;
                case '/kept':
                    // Node keeps the connection for a second less
                    response.writeHead(200, {'Keep-Alive': 'timeout=2'});
                    response.end();
                    break;
                case '/late':
                    setTimeout(() => response.end('late'), 1300);
                    break;
                default:
                    response.writeHead(404, 'Not Found');
                    response.end('no such route');
                    break;
                }
            });
        });
        await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
        base = `http://127.0.0.1:${server.address().port}`;
    });
    after(function () {
        server.close();
        // An upload that hangs would keep the tests from ending
        server.closeAllConnections();
    });

    it('should resolve on 200 and return the response body', async function () {
        await fs_tempdir(async function (d) {
            const file = fs_path_join(d, 'file.txt');
            await fs.promises.writeFile(file, 'hello');
            const {response, data} = await http_put_file(`${base}/200`, file);
            assert.strictEqual(response.statusCode, 200);
            assert.strictEqual(data.toString('utf8'), 'hello');
        });
    });
    it('should resolve on 201', async function () {
        await fs_tempdir(async function (d) {
            const file = fs_path_join(d, 'file.txt');
            await fs.promises.writeFile(file, 'hello');
            const {response} = await http_put_file(`${base}/201`, file);
            assert.strictEqual(response.statusCode, 201);
        });
    });
    it('should resolve on 204', async function () {
        await fs_tempdir(async function (d) {
            const file = fs_path_join(d, 'file.txt');
            await fs.promises.writeFile(file, 'hello');
            const {response, data} = await http_put_file(`${base}/204`, file);
            assert.strictEqual(response.statusCode, 204);
            assert.strictEqual(data.length, 0);
        });
    });
    it('should wait for the answer without a timeout, whatever the agent has', async function () {
        const {globalAgent} = http;
        const {timeout} = globalAgent.options; // 5 seconds in Node
        globalAgent.destroy(); // a connection kept from before has the old one
        globalAgent.options.timeout = 100;
        try {
            await fs_tempdir(async function (d) {
                const file = fs_path_join(d, 'file.txt');
                await fs.promises.writeFile(file, 'hello');
                const {data} = await http_put_file(`${base}/quiet`, file);
                assert.strictEqual(data.toString('utf8'), 'late');
            });
        }
        finally {
            globalAgent.options.timeout = timeout;
        }
    });
    it('should wait for the whole timeout on a connection kept from before', async function () {
        const {timeout} = http.globalAgent.options;
        await fs_tempdir(async function (d) {
            const file = fs_path_join(d, 'file.txt');
            await fs.promises.writeFile(file, 'hello');
            const {request} = await http_put_file(`${base}/kept`, file, {timeout});
            const next = await http_put_file(`${base}/late`, file, {timeout});
            assert.strictEqual(next.request.socket, request.socket);
            assert.strictEqual(next.data.toString('utf8'), 'late');
        });
    });
    it('should throw on 404 and include the response body', async function () {
        await fs_tempdir(async function (d) {
            const file = fs_path_join(d, 'file.txt');
            await fs.promises.writeFile(file, 'hello');
            await assert.rejects(http_put_file(`${base}/nope`, file), /404 Not Found[\s\S]*no such route/);
        });
    });
    it('should throw when the file cannot be read', async function () {
        const {createReadStream} = fs;

        // Once the request is already in flight, as with a broken disk
        fs.createReadStream = function () {
            return new stream.Readable({
                read: function () {
                    this.destroy(new Error('EIO: i/o error, read'));
                },
            });
        };
        try {
            await assert.rejects(http_put_file(`${base}/200`, __filename), /EIO/);
        }
        finally {
            fs.createReadStream = createReadStream;
        }
    });
    it('should send nothing with a Transfer-Encoding header', async function () {
        urls.length = 0;
        for (const name of ['Transfer-Encoding', 'transfer-encoding', 'TRANSFER-ENCODING']) {
            await assert.rejects(http_put_file(`${base}/200`, __filename, {headers: {[name]: 'chunked'}}), {
                message: `The file is sent with its Content-Length, without a ${name} header`,
            });
        }
        assert.deepStrictEqual(urls, []);
    });
    it('should send nothing of what is no regular file', async function () {
        if (process.platform === 'win32') {
            this.skip();
        }
        urls.length = 0;
        await fs_tempdir(async function (d) {
            const fifo = fs_path_join(d, 'fifo');
            child_process.execFileSync('mkfifo', [fifo]);
            const timer = setTimeout(open_fifo, 1000);
            try {
                for (const file of [d, '/dev/null', fifo]) {
                    await assert.rejects(http_put_file(`${base}/200`, file), {message: `Not a regular file: ${file}`});
                }
            }
            finally {
                clearTimeout(timer);
            }

            // Whoever waits for somebody to write to it would wait for ever
            function open_fifo() {
                fs.closeSync(fs.openSync(fifo, 'r+'));
            }
        });
        assert.deepStrictEqual(urls, []);
    });
    it('should upload an empty file', async function () {
        await fs_tempdir(async function (d) {
            const file = fs_path_join(d, 'file.txt');
            await fs.promises.writeFile(file, '');
            const {data} = await http_put_file(`${base}/200`, file);
            assert.strictEqual(data.length, 0);
        });
    });
    describe('a file that changes after its size was taken', function () {
        const {createReadStream} = fs;
        // The server would take this for the next request
        const extra = 'PUT /201 HTTP/1.1\r\nHost: x\r\n\r\n';
        beforeEach(function () {
            urls.length = 0;
        });
        afterEach(function () {
            fs.createReadStream = createReadStream;
        });
        it('should send no more than the size it declared', async function () {
            await fs_tempdir(async function (d) {
                const file = fs_path_join(d, 'file.txt');
                await fs.promises.writeFile(file, 'hello');
                before_reading(() => fs.appendFileSync(file, extra));
                const {data} = await http_put_file(`${base}/200`, file);
                assert.strictEqual(data.toString('utf8'), 'hello');
                await http_put_file(`${base}/204`, file);
                assert.deepStrictEqual(urls, ['/200', '/204']);
            });
        });
        it('should throw when there is less to send', async function () {
            await fs_tempdir(async function (d) {
                const file = fs_path_join(d, 'file.txt');
                await fs.promises.writeFile(file, 'hello');
                before_reading(() => fs.truncateSync(file, 2));
                await assert.rejects(http_put_file(`${base}/200`, file), /changed during the upload: 2 bytes read, not 5/);
            });
        });
        it('should send the file it opened when another one takes its place', async function () {
            await fs_tempdir(async function (d) {
                const file = fs_path_join(d, 'file.txt');
                await fs.promises.writeFile(file, 'hello');
                before_reading(function () {
                    fs.writeFileSync(`${file}.new`, 'something longer');
                    fs.renameSync(`${file}.new`, file);
                });
                const {data} = await http_put_file(`${base}/200`, file);
                assert.strictEqual(data.toString('utf8'), 'hello');
            });
        });
        it('should send nothing when the size is 0 and the file is not empty', async function () {
            if (!fs.existsSync('/proc/version')) {
                this.skip();
            }
            await assert.rejects(http_put_file(`${base}/200`, '/proc/version'), /size of the file is 0, but it is not empty/);
            assert.deepStrictEqual(urls, []);
        });
        function before_reading(fn) {
            fs.createReadStream = function (...args) {
                fn();
                return createReadStream(...args);
            };
        }
    });
    describe('an upload that fails halfway', function () {
        let rs;

        const {createReadStream} = fs;
        beforeEach(function () {
            fs.createReadStream = function (...args) {
                rs = createReadStream(...args);
                return rs;
            };
        });
        afterEach(function () {
            fs.createReadStream = createReadStream;
        });
        it('should close the file and send no more of it when the server refuses it', async function () {
            await fs_tempdir(async function (d) {
                const file = await big_file(d);
                await assert.rejects(http_put_file(`${base}/refused`, file), /403 Forbidden[\s\S]*expired/);
                await wait_while(() => !rs.destroyed);
                refused.resume();
                await wait_while(() => !refused.socket.destroyed);
                assert.strictEqual(refused.complete, false);
            });
        });
        it('should close the file when it is accepted before all of it was sent', async function () {
            await fs_tempdir(async function (d) {
                const file = await big_file(d);
                const {data} = await http_put_file(`${base}/early`, file);
                assert.strictEqual(data.toString('utf8'), 'enough');
                assert.strictEqual(rs.destroyed, true);
            });
        });
        it('should close the file when the connection is lost', async function () {
            await fs_tempdir(async function (d) {
                const file = await big_file(d);
                await assert.rejects(http_put_file(`${base}/reset`, file), /ECONNRESET|EPIPE/);
                await wait_while(() => !rs.destroyed);
            });
        });
        for (const url of ['/never-reads', '/never-answers', '/half-an-answer']) {
            it(`should give up when nothing moves for as long as the timeout [${url}]`, async function () {
                await fs_tempdir(async function (d) {
                    const file = await big_file(d);
                    const expected = {code: 'ECONNABORTED', message: 'timeout of 100ms exceeded'};
                    await assert.rejects(http_put_file(base + url, file, {timeout: 100}), expected);
                    await wait_while(() => !rs.destroyed);
                });
            });
            it(`should give up when the signal says so [${url}]`, async function () {
                await fs_tempdir(async function (d) {
                    const file = await big_file(d);
                    const signal = AbortSignal.timeout(100);
                    await assert.rejects(http_put_file(base + url, file, {signal}), {code: 'ABORT_ERR'});
                    await wait_while(() => !rs.destroyed);
                });
            });
        }
        it('should go on with an upload that takes longer than the timeout', async function () {
            this.timeout(20000);
            await fs_tempdir(async function (d) {
                const file = await big_file(d);
                const {data} = await http_put_file(`${base}/slow`, file, {timeout: 1000});
                assert.strictEqual(data.toString('utf8'), 'late');
            });
        });

        // More than the buffers of a connection hold
        async function big_file(dir) {
            const out = fs_path_join(dir, 'file.bin');
            await fs.promises.writeFile(out, '');
            await fs.promises.truncate(out, 64*1024*1024);
            return out;
        }
    });
});
