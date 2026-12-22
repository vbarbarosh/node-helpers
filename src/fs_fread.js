const fs = require('fs');

/**
 * The main use case is reading chunks of data from a file.
 *
 * A file is read in bytes: `byteLength` counts them, `length` counts the items.
 * In a Buffer an item is one byte, in a Uint16Array two.
 */
async function fs_fread(fp, buffer, offset = null, size = buffer.byteLength)
{
    const bytes_read = await new Promise(function (resolve, reject) {
        fs.read(fp, buffer, 0, size, offset, function (error, out) {
            error ? reject(error) : resolve(out);
        });
    });
    return (bytes_read === buffer.byteLength) ? buffer : buffer.subarray(0, bytes_read/buffer.BYTES_PER_ELEMENT);
}

module.exports = fs_fread;
