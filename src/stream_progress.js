const format_progress_bytes = require('./format_progress_bytes');
const format_progress_kilo = require('./format_progress_kilo');
const make_progress = require('./make_progress');
const stream = require('stream');

/**
 * Monitor the progress of data through a pipe, similar to the UNIX `pv` command.
 *
 * Requirements:
 * - should emit the first message as fast as possible
 * - should always emit 100% message
 *
 * @similar https://www.npmjs.com/package/progress-stream
 */
function stream_progress({objectMode = false, interval = 1000, total, user_friendly_status = s => console.log(s)} = {})
{
    let done = 0;
    let timer = null;

    const timeout = setTimeout(tick, 0);
    const progress = make_progress(total);
    const format_progress = objectMode ? format_progress_kilo : format_progress_bytes;
    return new stream.Transform({
        objectMode,
        // Called as soon as somebody wants the data, long before there is any
        read: function (size) {
            start();
            stream.Transform.prototype._read.call(this, size);
        },
        destroy: function (error, callback) {
            clearInterval(timer);
            clearTimeout(timeout);
            try {
                tick();
            }
            catch (error2) {
                callback(error || error2);
                return;
            }
            callback(error);
        },
        transform: function (buffer, encoding, callback) {
            start();
            if (objectMode) {
                done++;
                this.push(buffer);
            }
            else {
                done += buffer.length;
                this.push(buffer, encoding);
            }
            callback();
        },
    });

    // Not from the start: a stream that is never used is never destroyed either,
    // and its lines would go on for ever
    function start() {
        timer ??= setInterval(tick, interval).unref();
    }
    function tick() {
        progress.update(done);
        user_friendly_status(format_progress(progress));
    }
}

module.exports = stream_progress;
