/**
 * The options for a request with a JSON body. axios gives an object its type,
 * but would send text, bytes and a stream as a form.
 */
function http_json_options(body, options)
{
    if (typeof body === 'string' || is_bytes(body) || is_stream(body)) {
        const headers = {'Content-Type': 'application/json', ...options?.headers};
        return {...options, headers};
    }
    return options;
}

function is_bytes(body)
{
    return ArrayBuffer.isView(body) || body instanceof ArrayBuffer;
}

function is_stream(body)
{
    // A form of the package form-data is a stream as well, with a type of its own
    if (typeof body?.getHeaders === 'function') {
        return false;
    }
    return typeof body?.pipe === 'function' || typeof body?.getReader === 'function';
}

module.exports = http_json_options;
