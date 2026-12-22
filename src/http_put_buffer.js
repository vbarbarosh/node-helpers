const axios = require('axios');
const http_body = require('./http_body');

function http_put_buffer(url, body, options)
{
    const headers = {'Content-Type': 'application/octet-stream', ...options?.headers};
    return axios.put(url, http_body(body), {...options, headers}).then(v => v.data);
}

module.exports = http_put_buffer;
