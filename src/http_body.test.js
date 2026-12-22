const assert = require('assert');
const http_body = require('./http_body');
const stream = require('stream');

describe('http_body', function () {
    const bytes = new Uint8Array(Buffer.from('xxxx{"a":1}yyyy'));
    const pooled = Buffer.from('{"a":1}');
    const views = [
        {label: 'a part of a Uint8Array', view: bytes.subarray(4, 11)},
        {label: 'a DataView on a part', view: new DataView(bytes.buffer, bytes.byteOffset + 4, 7)},
        {label: 'a Uint8Array in the shared pool', view: new Uint8Array(pooled.buffer, pooled.byteOffset, pooled.length)},
        {label: 'a Buffer', view: pooled},
    ];
    for (const {label, view} of views) {
        it(`should give the bytes of ${label} alone`, function () {
            const actual = http_body(view);
            assert(Buffer.isBuffer(actual));
            assert.strictEqual(actual.toString(), '{"a":1}');
        });
        it(`should give the bytes of ${label} alone in a browser`, function () {
            const actual = without_buffer(() => http_body(view));
            assert.strictEqual(Buffer.from(actual.buffer).toString(), '{"a":1}');
        });
    }
    const others = [
        {label: 'an ArrayBuffer', body: bytes.buffer},
        {label: 'a stream', body: stream.Readable.from(['{"a":1}'])},
        {label: 'a string', body: '{"a":1}'},
        {label: 'an object', body: {a: 1}},
        {label: 'null', body: null},
        {label: 'undefined', body: undefined},
    ];
    for (const {label, body} of others) {
        it(`should return ${label} as it is`, function () {
            assert.strictEqual(http_body(body), body);
        });
    }
});

function without_buffer(fn)
{
    const buffer = globalThis.Buffer;
    globalThis.Buffer = undefined;
    try {
        return fn();
    }
    finally {
        globalThis.Buffer = buffer;
    }
}
