const ignore = require('./ignore');
const stream = require('stream');

function stream_multiplex(...streams)
{
    if (streams.length === 0) {
        // Multiplex of nothing is a sink which accepts and discards all writes
        // (the generic write/final below would never invoke their callbacks).
        return stream.Writable({
            objectMode: true,
            write: function (chunk, encoding, callback) {
                callback();
            },
        });
    }

    if (streams.length === 1) {
        return streams[0];
    }

    // `new stream.Writable()` will ignore second, third, etc. calls to `destroy`
    return stream.Writable({
        objectMode: true,
        construct: function (callback) {
            streams.forEach(s => s.once('error', e => this.destroy(e)));
            callback();
        },
        destroy: function (error, callback) {
            let done = 0;
            let final_error = error;
            streams.forEach(function (stream) {
                stream.destroy(error, function (error2) {
                    final_error = final_error || error2;
                    if (++done === streams.length) {
                        callback(final_error);
                    }
                });
            });
        },
        write: async function (chunk, encoding, callback) {
            let done = 0;
            streams.forEach(function (stream) {
                stream.write(chunk, encoding, function (error) {
                    if (++done === streams.length || error) {
                        callback(error);
                        callback = ignore;
                    }
                });
            });
        },
        final: async function (callback) {
            let done = 0;
            streams.forEach(function (s) {
                // `stream.compose` says 'finish' before it gives the error of its
                // last stream, and a clean-up may fail after 'finish' too
                stream.finished(s, {readable: false}, function (error) {
                    error = error ?? s.errored;
                    if (++done === streams.length || error) {
                        callback(error);
                        callback = ignore;
                    }
                });
                s.end();
            });
        },
    });
}

module.exports = stream_multiplex;
