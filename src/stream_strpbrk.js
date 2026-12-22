const stream = require('stream');
const {StringDecoder} = require('string_decoder');

/**
 * Split the input stream by consecutive delimiters in `chars`: a string or an
 * array of single characters
 */
function stream_strpbrk(chars = '\r\n')
{
    const pending = [];
    // StringDecoder buffers a multi-byte character split across chunk
    // boundaries; plain buf.toString() would corrupt it into �.
    const decoder = new StringDecoder('utf8');
    return new stream.Transform({
        objectMode: true,
        transform: function (str, encoding, callback) {
            str = Buffer.isBuffer(str) ? decoder.write(str) : str;

            let off = 0;
            // leading delimiters
            while (off < str.length) {
                if (!chars.includes(str[off])) {
                    break;
                }
                off++;
            }

            if (off && pending.length) {
                this.push(''.concat(...pending.splice(0)));
            }

            // Where each delimiter comes next, -1 once there is no more of it
            const next = [];
            for (let i = 0, end = chars.length; i < end; ++i) {
                next.push(str.indexOf(chars[i], off));
            }
            while (off < str.length) {
                // skip consecutive delimiters
                while (off < str.length) {
                    let stop = true;
                    for (let i = 0, end = chars.length; i < end; ++i) {
                        if (str[off] === chars[i]) {
                            off++;
                            stop = false;
                            break;
                        }
                    }
                    if (stop) {
                        break;
                    }
                }

                // find next delimiter
                const delims = [];
                for (let i = 0, end = chars.length; i < end; ++i) {
                    if (next[i] !== -1 && next[i] < off) {
                        next[i] = str.indexOf(chars[i], off);
                    }
                    if (next[i] !== -1) {
                        delims.push(next[i]);
                    }
                }

                // no delimiters were found
                if (!delims.length) {
                    const tmp = str.slice(off);
                    if (tmp.length) {
                        pending.push(tmp);
                    }
                    callback();
                    return;
                }

                delims.sort(fcmp);
                pending.push(str.slice(off, delims[0]));
                this.push(''.concat(...pending.splice(0)));
                off = delims[0];
            }
            callback();
        },
        flush: function (callback) {
            const tail = decoder.end();
            if (tail) {
                pending.push(tail);
            }
            if (pending.length) {
                this.push(''.concat(...pending.splice(0)));
            }
            callback();
        },
    });
}

function fcmp(a, b)
{
    return a - b;
}

module.exports = stream_strpbrk;
