const fs = require('fs');
const waitcb = require('./waitcb');

/**
 * The main use case is writing chunks of data to a file.
 */
async function fs_fwrite(fp, buffer, offset = null)
{
    let bytes_written = 0;

    // In bytes, not in items (`length`): in a Uint16Array an item is two bytes
    const total = buffer.byteLength;

    // A single write may take only a part, for example on a disk nearly full
    while (true) {
        const n = await waitcb(v => fs.write(fp, buffer, bytes_written, total - bytes_written, offset, v));
        bytes_written += n;
        if (bytes_written === total) {
            return bytes_written;
        }
        if (n === 0) {
            throw new Error(`Only ${bytes_written} of ${total} bytes were written`);
        }
        // With null the file's own position is used, which moves by itself
        if (offset !== null) {
            offset += n;
        }
    }
}

module.exports = fs_fwrite;
