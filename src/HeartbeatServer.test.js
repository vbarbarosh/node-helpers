const HeartbeatServer = require('./HeartbeatServer');
const Promise = require('bluebird');
const assert = require('assert');
const events = require('events');
const fs = require('fs');
const fs_assert_file_socket = require('./fs_assert_file_socket');
const fs_path_dirname = require('./fs_path_dirname');
const ignore = require('./ignore');
const net = require('net');
const ping_socket = require('./ping_socket');
const wait_while = require('./wait_while');

// 💎 Only the lack of a valid PING within WATCHDOG_INTERVAL is fatal

// 📕 Notes by ChatGPT
// If listen() fails (EADDRINUSE, perms, etc.), constructor will throw,
// and heartbeat_server will be undefined in finally { await heartbeat_server.dispose() }.

describe('HeartbeatServer', function () {
    it('Happy Path', async function () {
        const server = new HeartbeatServer();
        try {
            let counter = 0;
            server.on('heartbeat', () => counter++);
            await fs_assert_file_socket(server.socket_path);
            await ping_socket(server.socket_path);
            await ping_socket(server.socket_path);
            assert.strictEqual(counter, 2);
        }
        finally {
            await server.dispose();
        }
    });

    it('should use unique socket paths for instances created in the same second', async function () {
        const a = new HeartbeatServer();
        const b = new HeartbeatServer();
        try {
            assert.notStrictEqual(b.socket_path, a.socket_path);
            await fs_assert_file_socket(a.socket_path);
            await fs_assert_file_socket(b.socket_path);
            await ping_socket(b.socket_path);
        }
        finally {
            await a.dispose();
            await b.dispose();
        }
    });
    it('should reject the internal promise on dispose', async function () {
        const server = new HeartbeatServer();
        await fs_assert_file_socket(server.socket_path);
        const rejected = assert.rejects(server.promise(), /Server Closed/);
        await server.dispose();
        await rejected;
    });
    it('should dispose safely before the server starts listening, and twice', async function () {
        const server = new HeartbeatServer();
        await server.dispose();
        await server.dispose();
    });
    it('should dispose safely when listen failed', async function () {
        const a = new HeartbeatServer();
        try {
            // Same process + same second → same socket path → EADDRINUSE.
            // (If the paths ever become unique, b just starts normally and
            // only the idempotence below is exercised.)
            const b = new HeartbeatServer();
            if (b.socket_path === a.socket_path) {
                await assert.rejects(b.promise(), /Server Failed/);
            }
            await b.dispose();
            await b.dispose();
        }
        finally {
            await a.dispose();
        }
    });
    it('should dispose at once while clients keep their connections', async function () {
        const server = new HeartbeatServer(60000);
        const clients = [];
        try {
            const heartbeat = new Promise(v => server.once('heartbeat', v));
            await fs_assert_file_socket(server.socket_path);
            // One says nothing, one stops in the middle, one has pinged; none of them ever leaves
            for (const data of ['', 'PIN', 'PING']) {
                const client = net.connect({path: server.socket_path, allowHalfOpen: true});
                clients.push(client);
                client.write(data);
            }
            await heartbeat;
            await Promise.resolve(server.dispose()).timeout(1000);
        }
        finally {
            for (const client of clients) {
                client.destroy();
            }
            await server.dispose();
        }
    });
    it('should end a second dispose with the first', async function () {
        const server = new HeartbeatServer();
        const dir = fs_path_dirname(server.socket_path);
        await fs_assert_file_socket(server.socket_path);
        const first = server.dispose();
        await server.dispose();
        assert.strictEqual(fs.existsSync(dir), false);
        await first;
    });
    it('should leave a failed dispose to its caller', async function () {
        const server = new HeartbeatServer(50);
        const dir = fs_path_dirname(server.socket_path);
        await fs_assert_file_socket(server.socket_path);
        fs.chmodSync(dir, 0o500);
        try {
            // The server disposes of itself here: nobody could catch a failure of that call
            await assert.rejects(server.promise(), /No heartbeat/);
            await assert.rejects(server.dispose(), {code: 'EACCES'});
        }
        finally {
            fs.chmodSync(dir, 0o700);
            fs.rmSync(dir, {recursive: true});
        }
    });
    it('should count only an exact PING frame as a heartbeat', async function () {
        const server = new HeartbeatServer();
        try {
            let heartbeats = 0;
            const warnings = [];
            server.on('heartbeat', () => heartbeats++);
            server.on('warning', e => warnings.push(e.message));
            await fs_assert_file_socket(server.socket_path);
            // an empty connection, a partial frame, extra bytes, another word
            for (const data of ['', 'PIN', 'PINGPING', 'PING PING', 'ping', 'PONG']) {
                await ping_socket(server.socket_path, data);
            }
            await wait_while(() => warnings.length < 6);
            assert.strictEqual(heartbeats, 0);
            assert.ok(warnings.every(v => /Not a heartbeat/.test(v)), JSON.stringify(warnings));
            // the frame itself, also as `echo PING` sends it
            await ping_socket(server.socket_path, 'PING');
            await ping_socket(server.socket_path, 'PING\n');
            await wait_while(() => heartbeats < 2);
            assert.strictEqual(heartbeats, 2);
            assert.strictEqual(warnings.length, 6);
        }
        finally {
            await server.dispose();
        }
    });
    it('should answer OK to a ping only', async function () {
        const server = new HeartbeatServer();
        try {
            await fs_assert_file_socket(server.socket_path);
            for (const data of ['PING', 'PING\n']) {
                assert.strictEqual(String(await ping_socket(server.socket_path, data)), 'OK');
            }
            for (const data of ['X', 'PI', 'PONG', 'ping', 'PINGX', 'PING PING']) {
                assert.strictEqual(String(await ping_socket(server.socket_path, data)), '', data);
            }
        }
        finally {
            await server.dispose();
        }
    });
    it('should answer a ping that comes in pieces once it is whole', async function () {
        const server = new HeartbeatServer();
        try {
            let reply = '';
            await fs_assert_file_socket(server.socket_path);
            const client = net.connect(server.socket_path);
            client.on('data', v => reply += v);
            client.write('PI');
            // by its reply the server has read what the other one sent
            await ping_socket(server.socket_path);
            assert.strictEqual(reply, '');
            client.write('NG');
            await events.once(client, 'end');
            assert.strictEqual(reply, 'OK');
        }
        finally {
            await server.dispose();
        }
    });
    it('should warn of a client that sends no ping and stays', async function () {
        this.timeout(5000);
        const server = new HeartbeatServer(300);
        const timer = setInterval(() => ping_socket(server.socket_path).catch(ignore), 30);
        const clients = [];
        try {
            const warnings = [];
            server.promise().catch(ignore);
            server.on('warning', v => warnings.push(v.message));
            await fs_assert_file_socket(server.socket_path);
            for (const [data, expected] of [['', 'received 0 bytes'], ['PI', 'received 2 bytes'], ['PONG', 'received 4 bytes']]) {
                connect_and_stay(data);
                const deadline = Date.now() + 1000;
                await wait_while(() => (warnings.length === 0) && (Date.now() < deadline));
                assert.deepStrictEqual(warnings.splice(0), [`Not a heartbeat: expected PING, ${expected}`]);
            }

            // One that has sent its ping is dropped in silence
            connect_and_stay('PING');
            await Promise.delay(600);
            assert.deepStrictEqual(warnings, []);
        }
        finally {
            clearInterval(timer);
            for (const client of clients) {
                client.destroy();
            }
            await server.dispose();
        }
        function connect_and_stay(data) {
            // It keeps its side open also when the server has closed the other one
            const client = net.connect({path: server.socket_path, allowHalfOpen: true});
            client.on('error', ignore);
            client.write(data);
            clients.push(client);
        }
    });
    it('should warn of a client that sends a part of a ping and is alone', async function () {
        const server = new HeartbeatServer(500);
        try {
            const warnings = [];
            server.on('warning', v => warnings.push(v.message));
            await fs_assert_file_socket(server.socket_path);
            const client = net.connect(server.socket_path);
            client.on('error', ignore);
            client.write('PI');

            // Without a ping the server's own time is up first
            await assert.rejects(server.promise(), /No heartbeat/);
            assert.deepStrictEqual(warnings, ['Not a heartbeat: expected PING, received 2 bytes']);
        }
        finally {
            await server.dispose();
        }
    });
    it('should close at once a connection that can be no ping any more', async function () {
        this.timeout(5000);
        const server = new HeartbeatServer(1000);
        try {
            await fs_assert_file_socket(server.socket_path);
            const begin = Date.now();
            const client = net.connect(server.socket_path);
            client.write('PONG');
            client.resume();
            await events.once(client, 'end');
            // otherwise only once a whole interval has passed
            assert.ok(Date.now() - begin < 900, `${Date.now() - begin} ms`);
        }
        finally {
            await server.dispose();
        }
    });
    it('should count a client that leaves without reading the reply', async function () {
        const server = new HeartbeatServer();
        try {
            let heartbeats = 0;
            const warnings = [];
            server.on('heartbeat', () => heartbeats++);
            server.on('warning', v => warnings.push(v.message));
            await fs_assert_file_socket(server.socket_path);
            const client = net.connect(server.socket_path);
            client.write('PING', () => client.destroy());
            await wait_while(() => heartbeats === 0);
            await ping_socket(server.socket_path);
            assert.strictEqual(heartbeats, 2);
            assert.deepStrictEqual(warnings, []);
        }
        finally {
            await server.dispose();
        }
    });
    it('should not look at what a client sends after its ping', async function () {
        const server = new HeartbeatServer();
        try {
            let heartbeats = 0;
            const warnings = [];
            server.on('heartbeat', () => heartbeats++);
            server.on('warning', v => warnings.push(v.message));
            await fs_assert_file_socket(server.socket_path);
            for (const data of ['X', 'PONG', 'PING', 'X'.repeat(60)]) {
                await ping_and_send(server.socket_path, data);
            }
            // by its reply the server has read what the others sent
            await ping_socket(server.socket_path);
            assert.strictEqual(heartbeats, 5);
            assert.deepStrictEqual(warnings, []);
            await ping_and_send(server.socket_path, 'X'.repeat(61));
            await wait_while(() => warnings.length === 0);
            assert.strictEqual(heartbeats, 6);
            assert.deepStrictEqual(warnings, ['Client floods. Bytes recieved: 65']);
        }
        finally {
            await server.dispose();
        }
    });
    it('should not be kept alive by empty connections', async function () {
        const server = new HeartbeatServer(100);
        try {
            server.on('warning', function () {});
            await fs_assert_file_socket(server.socket_path);
            const socket_path = server.socket_path;
            const timer = setInterval(() => ping_socket(socket_path, '').catch(ignore), 20);
            try {
                await assert.rejects(server.promise(), /No heartbeat/);
            }
            finally {
                clearInterval(timer);
            }
        }
        finally {
            await server.dispose();
        }
    });
    it('should keep its socket to the user who runs it, and leave nothing behind', async function () {
        const server = new HeartbeatServer();
        const socket_path = server.socket_path;
        const dir = fs_path_dirname(socket_path);
        try {
            await fs_assert_file_socket(socket_path);
            assert.strictEqual(fs.statSync(socket_path).mode & 0o777, 0o600);
            assert.strictEqual(fs.statSync(dir).mode & 0o777, 0o700);
        }
        finally {
            await server.dispose();
        }
        assert.strictEqual(fs.existsSync(socket_path), false);
        assert.strictEqual(fs.existsSync(dir), false);
    });
    it('should emit a "warning" event when a client floods', async function () {
        const server = new HeartbeatServer();
        try {
            const warnings = [];
            server.on('warning', e => warnings.push(e));
            await fs_assert_file_socket(server.socket_path);
            const client = net.connect(server.socket_path);
            await new Promise(resolve => client.on('connect', resolve));
            client.on('error', function () {}); // the server destroys the socket mid-write
            client.write(Buffer.alloc(2*1024*1024));
            await wait_while(() => warnings.length === 0);
            assert.match(warnings[0].message, /floods/);
            client.destroy();
        }
        finally {
            await server.dispose();
        }
    });
    it('should leave no timer behind when its socket cannot be made', function () {
        const {mkdtempSync} = fs;
        const before = count_timers();
        fs.mkdtempSync = function () {
            throw new Error('No space left on device');
        };
        try {
            assert.throws(() => new HeartbeatServer(), /No space left on device/);
        }
        finally {
            fs.mkdtempSync = mkdtempSync;
        }
        assert.strictEqual(count_timers(), before);
    });
    it('should reject when no heartbeat received in an expected interval', async function () {
        const server = new HeartbeatServer(50);
        try {
            await assert.rejects(server.promise(), function (error) {
                return error.exit_code === 124 && /No heartbeat/.test(error.message);
            });
        }
        finally {
            await server.dispose();
        }
    });
    it('should take its interval from a text', async function () {
        const server = new HeartbeatServer('50');
        await assert.rejects(server.promise(), /No heartbeat for the last 50ms/);
    });
    it('should not send any heartbeat signals after rejection', async function () {
        const server = new HeartbeatServer(50);
        try {
            let heartbeats = 0;
            server.on('heartbeat', () => heartbeats++);
            const socket_path = server.socket_path;
            await assert.rejects(server.promise());
            // The watchdog disposed itself: the socket is gone, and no
            // heartbeat may have been emitted along the way.
            await assert.rejects(ping_socket(socket_path));
            assert.strictEqual(heartbeats, 0);
        }
        finally {
            await server.dispose();
        }
    });
});

// Sends a ping and, once the server has replied, `data` on the same connection
async function ping_and_send(socket_path, data)
{
    // Half-open: by default the client would end as soon as the server does
    const client = net.connect({path: socket_path, allowHalfOpen: true});
    client.setTimeout(1000, () => client.destroy());
    client.on('error', ignore);
    client.once('data', () => client.end(data));
    client.write('PING');
    await new Promise(v => client.on('close', v));
}

function count_timers()
{
    return process.getActiveResourcesInfo().filter(v => v === 'Timeout').length;
}
