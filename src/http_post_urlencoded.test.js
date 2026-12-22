const assert = require('assert');
const axios = require('axios');
const http = require('http');
const http_post_urlencoded = require('./http_post_urlencoded');

describe('http_post_urlencoded', function () {
    let server;
    let url;

    before(function (done) {
        // Answers with what it has received
        server = http.createServer(async function (request, response) {
            const body = Buffer.concat(await request.toArray());
            response.setHeader('Content-Type', 'application/json');
            response.end(JSON.stringify({method: request.method, type: request.headers['content-type'], body: body.toString()}));
        });
        server.listen(0, '127.0.0.1', function () {
            url = `http://127.0.0.1:${server.address().port}`;
            done();
        });
    });

    after(function (done) {
        server.closeAllConnections();
        server.close(done);
    });

    it('should send an object as a form', async function () {
        const res = await http_post_urlencoded(url, {a: 'x y', b: [1, 2]});
        assert.deepStrictEqual(res, {method: 'POST', type: 'application/x-www-form-urlencoded', body: 'a=x%20y&b=1&b=2'});
    });
    it('should send a form whatever type is the default of axios', async function () {
        axios.defaults.headers.post['Content-Type'] = 'application/json';
        try {
            const res = await http_post_urlencoded(url, {a: 1});
            assert.deepStrictEqual(res, {method: 'POST', type: 'application/x-www-form-urlencoded', body: 'a=1'});
        }
        finally {
            delete axios.defaults.headers.post['Content-Type'];
        }
    });
    it('should send the type given by the caller', async function () {
        const type = 'application/x-www-form-urlencoded; charset=utf-8';
        const res = await http_post_urlencoded(url, {a: 1}, {headers: {'content-type': type}});
        assert.strictEqual(res.type, type);
    });
});
