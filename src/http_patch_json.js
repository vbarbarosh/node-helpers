const axios = require('axios');

function http_patch_json(url, body, options)
{
    // axios gives an object its type, but would send a string or a Buffer as a form
    if (typeof body === 'string' || ArrayBuffer.isView(body)) {
        const headers = {'Content-Type': 'application/json', ...options?.headers};
        return axios.patch(url, body, {...options, headers}).then(v => v.data);
    }
    return axios.patch(url, body, options).then(v => v.data);
}

module.exports = http_patch_json;
