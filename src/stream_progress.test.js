const Promise = require('bluebird');
const assert = require('assert');
const shell_stdall = require('./shell_stdall');
const stream = require('stream');
const stream_progress = require('./stream_progress');
const wait_while = require('./wait_while');

describe('stream_progress', function () {
    it('should pass bytes through unchanged and report 100% at the end', async function () {
        const statuses = [];
        const input = [Buffer.from('aaa'), Buffer.from('bbb')];
        const progress = stream_progress({interval: 60000, total: 6, user_friendly_status: s => statuses.push(s)});
        const out = Buffer.concat(await stream.Readable.from(input).pipe(progress).toArray());
        assert.strictEqual(out.toString('utf8'), 'aaabbb');
        assert.ok(statuses.length >= 1, 'no status messages emitted');
        assert.match(statuses[statuses.length - 1], /100%/);
    });
    it('should count items in objectMode', async function () {
        const statuses = [];
        const progress = stream_progress({objectMode: true, interval: 60000, total: 3, user_friendly_status: s => statuses.push(s)});
        const out = await stream.Readable.from([{a: 1}, {b: 2}, {c: 3}]).pipe(progress).toArray();
        assert.deepStrictEqual(out, [{a: 1}, {b: 2}, {c: 3}]);
        assert.match(statuses[statuses.length - 1], /100%/);
    });
    it('should emit the first message before any data arrives', async function () {
        const statuses = [];
        const progress = stream_progress({interval: 60000, total: 6, user_friendly_status: s => statuses.push(s)});
        await new Promise(resolve => setTimeout(resolve, 10));
        assert.ok(statuses.length >= 1, 'no early status message');
        progress.destroy();
    });
    describe('the messages before the first data', function () {
        const ways = {
            'a pipeline': function (input, progress) {
                return stream.promises.pipeline(input, progress, discard());
            },
            'a pipeline that starts with a generator': function (input, progress) {
                return stream.promises.pipeline(() => input[Symbol.asyncIterator](), progress, discard());
            },
            'a part of stream.compose': function (input, progress) {
                return stream.promises.pipeline(input, stream.compose(progress, new stream.PassThrough()), discard());
            },
            'pipe': function (input, progress) {
                return stream.promises.finished(input.pipe(progress).resume());
            },
        };
        for (const [name, start] of Object.entries(ways)) {
            it(`should go on while it is awaited [${name}]`, async function () {
                const statuses = [];
                const input = new stream.PassThrough();
                const promise = start(input, stream_progress({interval: 5, user_friendly_status: v => statuses.push(v)}));
                await wait_while(() => statuses.length < 5);
                input.end('aaa');
                await promise;
                const {length} = statuses;
                await Promise.delay(50);
                assert.strictEqual(statuses.length, length);
            });
        }
        it('should end with the first one when nobody uses the stream', async function () {
            const statuses = [];

            // As when another argument of the same pipeline() throws
            stream_progress({interval: 5, user_friendly_status: v => statuses.push(v)});
            await Promise.delay(100);
            assert.strictEqual(statuses.length, 1);
        });
        function discard() {
            return new stream.PassThrough().resume();
        }
    });
    it('should not keep a program from ending', async function () {
        this.timeout(20000);

        // `pipe` leaves the stream open when its source fails
        const code = `
            const stream = require('stream');
            const stream_progress = require('./stream_progress');

            const input = new stream.PassThrough();
            input.on('error', e => console.log(e.message));
            input.pipe(stream_progress({user_friendly_status: v => v})).resume();
            setImmediate(() => input.destroy(new Error('Connection lost')));
        `;
        const {stdout} = await shell_stdall([process.execPath, '-e', code], {cwd: __dirname, timeout: 10000});
        assert.strictEqual(stdout, 'Connection lost\n');
    });
    it('should emit an error when destroyed with one', async function () {
        const error = new Error('boom');
        const events = [];
        const progress = stream_progress({interval: 60000, user_friendly_status: function () {}});
        progress.on('error', v => events.push(v));
        const closed = new Promise(resolve => progress.on('close', resolve));
        progress.destroy(error);
        await closed;
        assert.deepStrictEqual(events, [error]);
    });
    it('should reject a pipeline when destroyed with an error', async function () {
        const error = new Error('boom');
        const input = new stream.PassThrough();
        const progress = stream_progress({interval: 60000, user_friendly_status: function () {}});
        const output = new stream.PassThrough();
        const promise = stream.promises.pipeline(input, progress, output);
        progress.destroy(error);
        await assert.rejects(promise, error);
    });
    it('should preserve a destroy error when the final status callback throws', async function () {
        const error = new Error('boom');
        const progress = stream_progress({
            interval: 60000,
            user_friendly_status: function () {
                throw new Error('status failed');
            },
        });
        const promise = stream.promises.finished(progress);
        progress.destroy(error);
        await assert.rejects(promise, error);
    });
});
