const axios = require('axios');

function http_put_buffer(url, body, options)
{
    const headers = {'Content-Type': 'application/octet-stream', ...options?.headers};
    return axios.put(url, body, {...options, headers}).then(v => v.data);
}

module.exports = http_put_buffer;
