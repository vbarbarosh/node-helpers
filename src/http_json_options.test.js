const FormDataPackage = require('form-data');
const assert = require('assert');
const http_json_options = require('./http_json_options');
const stream = require('stream');

describe('http_json_options', function () {
    const options = {timeout: 1000, headers: {Accept: 'text/plain'}};
    const typed = [
        {label: 'a string', body: '{"a":1}'},
        {label: 'a Buffer', body: Buffer.from('{"a":1}')},
        {label: 'a Uint8Array', body: new Uint8Array(7)},
        {label: 'an ArrayBuffer', body: new ArrayBuffer(7)},
        {label: 'a stream', body: stream.Readable.from(['{"a":1}'])},
        {label: 'a web stream', body: new ReadableStream()},
    ];
    for (const {label, body} of typed) {
        it(`should name the type of ${label}`, function () {
            const actual = http_json_options(body, options);
            assert.deepStrictEqual(actual, {timeout: 1000, headers: {'Content-Type': 'application/json', Accept: 'text/plain'}});
        });
    }
    const others = [
        {label: 'an object', body: {a: 1}},
        {label: 'a FormData', body: new FormData()},
        {label: 'a form of the package form-data', body: new FormDataPackage()},
        {label: 'a URLSearchParams', body: new URLSearchParams({a: 1})},
        {label: 'a Blob', body: new Blob(['{"a":1}'])},
        {label: 'null', body: null},
        {label: 'no body', body: undefined},
    ];
    for (const {label, body} of others) {
        it(`should leave the type of ${label} to axios`, function () {
            assert.strictEqual(http_json_options(body, options), options);
        });
    }
});
