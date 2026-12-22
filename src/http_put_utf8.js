const axios = require('axios');

async function http_put_utf8(url, utf8, options)
{
    const headers = {'Content-Type': 'text/plain; charset=utf-8', ...options?.headers};
    return axios.put(url, utf8, {...options, headers}).then(v => v.data);
}

module.exports = http_put_utf8;
