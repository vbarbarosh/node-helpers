const axios = require('axios');
const http_body = require('./http_body');

async function http_put_utf8(url, utf8, options)
{
    const headers = {'Content-Type': 'text/plain; charset=utf-8', ...options?.headers};
    return axios.put(url, http_body(utf8), {...options, headers}).then(v => v.data);
}

module.exports = http_put_utf8;
