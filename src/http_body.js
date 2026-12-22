/**
 * axios sends the whole memory behind a typed array or a DataView, even when
 * the view is only a part of it: hand over the bytes of the view alone.
 */
function http_body(body)
{
    if (!ArrayBuffer.isView(body)) {
        return body;
    }
    if (typeof Buffer === 'undefined') {
        // A browser has no Buffer: a copy in a memory of its own
        return new Uint8Array(body.buffer, body.byteOffset, body.byteLength).slice();
    }
    // The one view that axios sends right
    return Buffer.from(body.buffer, body.byteOffset, body.byteLength);
}

module.exports = http_body;
