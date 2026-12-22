const axios = require('axios');
const http_body = require('./http_body');
const http_json_options = require('./http_json_options');

function http_post_json(url, body, options)
{
    return axios.post(url, http_body(body), http_json_options(body, options)).then(v => v.data);
}

module.exports = http_post_json;
