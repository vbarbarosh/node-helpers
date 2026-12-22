const ignore = require('./ignore');
const stream = require('stream');

/**
 * Pass each item through a user-defined generator, passes down each yielded item.
 */
function stream_map_flatten(fn)
{
    // Duplex.from with a generator would wait by itself, but before Node 24.16
    // it never ends when its source fails
    let wake = ignore;
    return new stream.Transform({
        objectMode: true,
        transform: async function (item, encoding, callback) {
            try {
                for await (const chunk of fn(item)) {
                    // null is an eof mark, pushing it would end the stream
                    const is_item = chunk !== null && chunk !== undefined;
                    if (is_item && !this.push(chunk) && !this.destroyed) {
                        // Enough for now: go on when the reader asks for more
                        await new Promise(v => wake = v);
                    }
                    if (this.destroyed) {
                        // The reader has gone: leaving the loop ends the generator
                        break;
                    }
                }
                callback();
            }
            catch (error) {
                callback(error);
            }
        },
        read: function (size) {
            wake();
            stream.Transform.prototype._read.call(this, size);
        },
        destroy: function (error, callback) {
            wake();
            callback(error);
        },
    });
}

module.exports = stream_map_flatten;
