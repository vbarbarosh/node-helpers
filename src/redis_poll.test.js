const assert = require('assert');
const redis_poll = require('./redis_poll');

describe('redis_poll', function () {
    it('should finish a job whose status messages are lost', async function () {
        const messages = [{uid: 'u1', expires_at: new Date(Date.now() + 60*1000).toJSON()}];
        const responses = [];

        await assert.rejects(redis_poll({
            version: '1.0.0',
            log: make_log(),
            redis: {
                rPush: async function () {
                    throw new Error('Socket closed unexpectedly');
                },
            },
            redis_output_queue: 'test_output',
            poll_message: async function () {
                if (messages.length === 0) {
                    throw new Error('STOP');
                }
                return messages.shift();
            },
            push_response: async v => responses.push(v),
            callback: async function ({user_friendly_status}) {
                await user_friendly_status('1 of 2');
                return 'ok';
            },
        }), /STOP/);

        assert.deepStrictEqual(responses, [{uid: 'u1', version: '1.0.0', type: 'resolve', value: 'ok'}]);
    });
});

// A log that writes nothing
function make_log()
{
    return Object.assign(function () {}, {spawn: make_log});
}
