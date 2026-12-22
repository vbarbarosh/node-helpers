const axios = require('axios');
const qs = require('querystring');

function http_post_urlencoded(url, body, options)
{
    const headers = {'Content-Type': 'application/x-www-form-urlencoded', ...options?.headers};
    return axios.post(url, qs.stringify(body), {...options, headers}).then(v => v.data);
}

module.exports = http_post_urlencoded;
