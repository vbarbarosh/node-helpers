const assert = require('assert');
const axios = require('axios');
const format_error_report = require('./format_error_report');
const ignore = require('./ignore');
const stream = require('stream');

describe('format_error_report', function () {
    it('should report falsy errors as JSON', function () {
        assert.strictEqual(format_error_report(null), '{"error":null}');
        assert.strictEqual(format_error_report(undefined), '{"error":"---undefined---"}');
    });
    it('should report plain errors as JSON', function () {
        const out = JSON.parse(format_error_report(Object.assign(new Error('boom'), {code: 'E_BOOM'})));
        assert.strictEqual(out.code, 'E_BOOM');
        assert.strictEqual(out.name, 'Error');
        assert.strictEqual(out.message, 'boom');
        assert.ok(Array.isArray(out.stack));
    });
    it('should mask sensitive headers case-insensitively', function () {
        const error = {
            message: 'failed',
            config: {
                method: 'get',
                url: 'https://example.invalid/api',
                headers: {
                    Authorization: 'Bearer TOP_SECRET',
                    'PROXY-AUTHORIZATION': 'Basic PROXY_SECRET',
                    Cookie: 'sid=COOKIE_SECRET',
                    'set-cookie': ['a=SET_SECRET'],
                    'x-Api-Key': 'APIKEY_SECRET',
                    'API-KEY': 'APIKEY_SECRET2',
                    'X-AUTH-TOKEN': 'AUTHTOKEN_SECRET',
                    'Content-Type': 'application/json',
                    Accept: 'text/plain',
                },
            },
            stack: 'stack',
        };
        const out = format_error_report(error);
        assert.ok(!/SECRET/.test(out), out);
        assert.ok(out.includes('"Authorization": "***"'), out);
        assert.ok(out.includes('"PROXY-AUTHORIZATION": "***"'), out);
        assert.ok(out.includes('"Cookie": "***"'), out);
        assert.ok(out.includes('"set-cookie": "***"'), out);
        assert.ok(out.includes('"x-Api-Key": "***"'), out);
        assert.ok(out.includes('"API-KEY": "***"'), out);
        assert.ok(out.includes('"X-AUTH-TOKEN": "***"'), out);
        assert.ok(out.includes('"Content-Type": "application/json"'), out);
        assert.ok(out.includes('"Accept": "text/plain"'), out);
        assert.ok(out.includes('GET https://example.invalid/api'), out);
        // the input is not mutated
        assert.strictEqual(error.config.headers.Authorization, 'Bearer TOP_SECRET');
    });
    it('should mask headers nested per method (axios style)', function () {
        const error = {
            message: 'failed',
            config: {
                method: 'post',
                url: 'https://example.invalid/api',
                headers: {
                    common: {Accept: 'application/json', AUTHORIZATION: 'Bearer COMMON_SECRET'},
                    post: {'Content-Type': 'application/json', 'X-API-Key': 'POST_SECRET'},
                    cookie: 'sid=TOP_SECRET',
                },
            },
            stack: 'stack',
        };
        const out = format_error_report(error);
        assert.ok(!/SECRET/.test(out), out);
        assert.ok(out.includes('"AUTHORIZATION": "***"'), out);
        assert.ok(out.includes('"X-API-Key": "***"'), out);
        assert.ok(out.includes('"cookie": "***"'), out);
        assert.ok(out.includes('"Accept": "application/json"'), out);
        assert.ok(out.includes('"Content-Type": "application/json"'), out);
    });
    it('should mask headers exposed through toJSON (AxiosHeaders)', function () {
        const headers = {toJSON: () => ({Authorization: 'Bearer TOP_SECRET', Accept: '*/*'})};
        const out = format_error_report({message: 'failed', config: {method: 'get', url: '/x', headers}, stack: 'stack'});
        assert.ok(!/TOP_SECRET/.test(out), out);
        assert.ok(out.includes('"Authorization": "***"'), out);
        assert.ok(out.includes('"Accept": "*/*"'), out);
    });
    it('should mask headers that say themselves how they are written as JSON', function () {
        const headers = {Authorization: 'Bearer SECRET', Accept: 'text/plain'};
        headers.toJSON = function () {
            return {...headers};
        };
        const report = format_error_report({message: 'failed', config: {method: 'get', url: '/x', headers}, stack: 'stack'});
        assert.ok(!/SECRET/.test(report), report);
        assert.ok(report.includes('"Accept": "text/plain"'), report);
    });
    it('should mask URL userinfo and sensitive query parameters', function () {
        const url = 'https://user:PASS_SECRET@example.invalid/p?token=T_SECRET&client_id=42&X-Api-Key=K_SECRET&access_token=A_SECRET&password=P_SECRET&sig=S_SECRET&auth=AU_SECRET&page=2#frag';
        const out = format_error_report({message: 'failed', config: {method: 'get', url, headers: {}}, stack: 'stack'});
        assert.ok(!/SECRET/.test(out), out);
        assert.ok(out.includes('GET https://***@example.invalid/p?token=***&client_id=42&X-Api-Key=***&access_token=***&password=***&sig=***&auth=***&page=2#frag'), out);
    });
    it('should mask query parameters whose name segments look secret', function () {
        const names = ['apiKey', 'api_key', 'api-key', 'api.key', 'apikey', 'APIKEY', 'accessToken', 'access_token', 'accesstoken',
            'x-auth-token', 'X-Auth-Token', 'AUTHORIZATION', 'client_secret', 'clientSecret', 'pass', 'passwd', 'pwd', 'password',
            'signature', 'sig', 'key', 'token', 'auth', 'secret', 'user.password', 'oauth_token', 'sort_key_word', 'sig%5Fv2'];
        names.forEach(function (name) {
            const out = format_error_report({message: 'failed', config: {method: 'get', url: `/x?${name}=S_SECRET&page=2`, headers: {}}, stack: 'stack'});
            assert.ok(out.includes(`GET /x?${name}=***&page=2`), `${name}: ${out}`);
        });
    });
    it('should not mask ordinary names that merely contain a secret-looking word', function () {
        const names = ['keyword', 'keyboard', 'design', 'author', 'authors', 'signal', 'monkey', 'passport', 'tokenizer',
            'secretary', 'client_id', 'page', 'q', 'passphrase_hint'];
        names.forEach(function (name) {
            const out = format_error_report({message: 'failed', config: {method: 'get', url: `/x?${name}=visible&page=2`, headers: {}}, stack: 'stack'});
            assert.ok(out.includes(`GET /x?${name}=visible&page=2`), `${name}: ${out}`);
        });
    });
    it('should mask relative URLs and leave URLs without secrets untouched', function () {
        const a = format_error_report({message: 'failed', config: {method: 'get', url: '/api/items?secret=S_SECRET&q=hello', headers: {}}, stack: 'stack'});
        assert.ok(a.includes('GET /api/items?secret=***&q=hello'), a);
        const b = format_error_report({message: 'failed', config: {method: 'get', url: 'https://example.invalid/a/b?q=hello&page=2', headers: {}}, stack: 'stack'});
        assert.ok(b.includes('GET https://example.invalid/a/b?q=hello&page=2'), b);
    });
    it('should mask credential headers by their name, whatever the vendor', function () {
        const names = ['X-Goog-Api-Key', 'Private-Token', 'X-Access-Token', 'X-Amz-Security-Token', 'X-CSRF-Token', 'X-XSRF-TOKEN',
            'apikey', 'CF-Access-Client-Secret', 'X-Vault-Token', 'Ocp-Apim-Subscription-Key', 'DD-API-KEY', 'X-Auth-Key',
            'X-Shopify-Access-Token', 'X-Session-Token', 'Token', 'X-Hub-Signature', 'Authorization'];
        const headers = Object.fromEntries(names.map(v => [v, 'H_SECRET']));
        const out = format_error_report({message: 'failed', config: {method: 'get', url: '/x', headers: {...headers, Accept: 'text/plain', 'Keep-Alive': 'timeout=5'}}, stack: 'stack'});
        assert.ok(!/SECRET/.test(out), out);
        assert.ok(out.includes('"Accept": "text/plain"'), out);
        assert.ok(out.includes('"Keep-Alive": "timeout=5"'), out);
    });
    it('should mask userinfo up to the last "@", also in a scheme-relative URL', function () {
        const a = format_error_report({message: 'failed', config: {method: 'get', url: 'https://admin:P@ss_SECRET@db.example.invalid/x', headers: {}}, stack: 'stack'});
        assert.ok(a.includes('GET https://***@db.example.invalid/x'), a);
        const b = format_error_report({message: 'failed', config: {method: 'get', url: '//admin:PASS2_SECRET@db.example.invalid/x', headers: {}}, stack: 'stack'});
        assert.ok(b.includes('GET //***@db.example.invalid/x'), b);
    });
    it('should mask query names written without separators, in the plural or with a number', function () {
        const names = ['authtoken', 'AUTHTOKEN', 'APIToken', 'accesskey', 'ACCESSKEY', 'secretkey', 'SECRETKEY', 'apisecret', 'clientsecret',
            'CLIENTSECRET', 'sessiontoken', 'refreshtoken', 'idtoken', 'csrftoken', 'privatekey', 'hapikey', 'tokens', 'api_keys',
            'password1', 'NEWPASSWORD', 'passphrase', 'pw', 'code', 'jwt', 'sid', 'sessionid', 'session_id', 'otp', 'client_assertion',
            'SAMLResponse', '_csrf', 'credentials'];
        names.forEach(function (name) {
            const out = format_error_report({message: 'failed', config: {method: 'get', url: `/x?${name}=S_SECRET&page=2`, headers: {}}, stack: 'stack'});
            assert.ok(out.includes(`GET /x?${name}=***&page=2`), `${name}: ${out}`);
        });
    });
    it('should still leave ordinary names alone', function () {
        const names = ['postal_code', 'barcode', 'encode', 'hotkeys', 'turkey', 'sessions_count', 'codes', 'sidebar'];
        names.forEach(function (name) {
            const out = format_error_report({message: 'failed', config: {method: 'get', url: `/x?${name}=visible&page=2`, headers: {}}, stack: 'stack'});
            assert.ok(out.includes(`GET /x?${name}=visible&page=2`), `${name}: ${out}`);
        });
    });
    it('should mask pairs after ";" and "#", and secrets nested in a value', function () {
        const urls = [
            'https://api.example.invalid/x?a=1;token=SEMI_SECRET',
            'https://api.example.invalid/cb#access_token=FRAG_SECRET&state=1',
            'https://api.example.invalid/x?next=https://u:NESTED1_SECRET@h.invalid/?token=NESTED2_SECRET',
            'https://api.example.invalid/x?callback=https%3A%2F%2Fcb.invalid%2Fhook%3Ftoken%3DNESTED3_SECRET',
            'https://api.example.invalid/x?filter=%7B%22password%22%3A%22JSON_SECRET%22%2C%22page%22%3A2%7D',
        ];
        urls.forEach(function (url) {
            const out = format_error_report({message: 'failed', config: {method: 'get', url, headers: {}}, stack: 'stack'});
            assert.ok(!/SECRET/.test(out), out);
        });
        const out = format_error_report({message: 'failed', config: {method: 'get', url: urls[1], headers: {}}, stack: 'stack'});
        assert.ok(out.includes('GET https://api.example.invalid/cb#access_token=***&state=1'), out);
    });
    it('should mask URLs in the message, the stack and header values', function () {
        const message = 'Failed to parse URL from https://user:M1_SECRET@127.0.0.1:99999/x?token=M2_SECRET';
        const error = {
            message,
            stack: `TypeError: ${message}\n    at fetch (node:internal/deps/undici/undici:1:1)`,
            config: {method: 'get', url: '/x', headers: {Referer: 'https://u:R1_SECRET@app.invalid/?token=R2_SECRET'}},
        };
        const a = format_error_report(error);
        assert.ok(!/SECRET/.test(a), a);
        assert.ok(a.includes('Failed to parse URL from https://***@127.0.0.1:99999/x?token=***'), a);
        assert.ok(a.includes('"Referer": "https://***@app.invalid/?token=***"'), a);
        const b = format_error_report(Object.assign(new Error(message), {stack: error.stack}));
        assert.ok(!/SECRET/.test(b), b);
        assert.ok(b.includes('at fetch (node:internal/deps/undici/undici:1:1)'), b);
    });
    it('should not slow down on a long word', function () {
        this.timeout(2000);
        const word = 'deadbeef01'.repeat(10000);
        assert.ok(format_error_report(new Error(word)).includes(word));
    });
    it('should not slow down on a long run of digits in a link', function () {
        this.timeout(2000);
        const link = `https://example.com/?${'1'.repeat(100000)}a=1`;
        assert.ok(format_error_report({message: `GET ${link} failed`}).includes(link));
    });
    it('should not slow down on links and JSON nested in each other', function () {
        this.timeout(2000);
        const link = nested_link(22, 'https://example.com/?page=1');
        const errors = [
            new Error(link),
            {message: 'failed', config: {method: 'get', url: link, headers: {}}},
            axios_error({data: {error: link}}),
        ];
        for (const error of errors) {
            assert.match(format_error_report(error), /next%(25)*3D\*\*\*/);
        }
    });
    it('should look three levels deep into a value, and mask what lies deeper as a whole', function () {
        for (const levels of [0, 1, 2, 3, 4, 10]) {
            const report = format_error_report(new Error(nested_link(levels, 'https://example.com/?token=SECRET&size=2')));
            assert.ok(!/SECRET/.test(report), report);
            assert.strictEqual(/size(=|%(25)*3D)2/.test(report), levels <= 3, report);
        }
    });
    it('should mask each text of JSON in a value, whatever the other texts hold', function () {
        const deep = `https://a.example/?u=${encodeURIComponent(`https://b.example/?next=${encodeURIComponent('/home?t=10:30')}`)}`;
        const inside = `/cb?state=${encodeURIComponent('{"password":"SECRET"}')}`;
        const items = [
            [{returnTo: '/cb?token=SECRET', origin: deep}, {returnTo: '/cb?token=***', origin: deep}],
            [{returnTo: '/cb?token=SECRET', password: 'x'}, {returnTo: '/cb?token=***', password: '***'}],
            [['/cb?token=SECRET', 'https://a.example/?sig=SECRET&w=1'], ['/cb?token=***', 'https://a.example/?sig=***&w=1']],
            [['https://u:SE CRET@a.example/', 'see /cb?token=SEC RET'], ['https://***@a.example/', 'see /cb?token=***']],
            [{Cookie: 'theme=dark; token=SECRET'}, {Cookie: 'theme=dark; token=***'}],
            [{dsn: 'Server=db; User Id=sa; Password=SECRET; Encrypt=yes'}, {dsn: 'Server=db; User Id=sa; Password=***; Encrypt=yes'}],
            [{q: 'page=2 & token=SECRET'}, {q: 'page=2 & token=***'}],
            [[`see ${inside} now`], [`see ${inside.replace('SECRET', '***')} now`]],
        ];
        for (const [state, expected] of items) {
            const link = `https://idp.example/authorize?client_id=app&state=${encodeURIComponent(JSON.stringify(state))}`;
            const masked = `https://idp.example/authorize?client_id=app&state=${encodeURIComponent(JSON.stringify(expected))}`;
            const report = format_error_report(new Error(`GET ${link} failed`));
            assert.strictEqual(JSON.parse(report).message, `GET ${masked} failed`);
            assert.strictEqual(report_url(link), masked);
        }
    });
    it('should not take links side by side in a value for links inside each other', function () {
        const links = ['a', 'b', 'c', 'd', 'e', 'f'].map(v => `https://img.example/${v}.png?w=100`);
        const values = [
            links.join(','),
            `${links.join(',')},https://img.example/icons//g@2x.png?at=10:30`,
            `${links.join(',')},https://img.example/g.png?off=10%25`,
            `${links.join(',')},https://img.example/g.png?off=10%`,
            JSON.stringify(links),
            JSON.stringify({a: links[0], b: links[1], c: links[2], size: 100}),
            JSON.stringify(['me?fields=id', 'me/friends?limit=5', 'me/photos?limit=5', 'me/likes?limit=5'].map(v => ({method: 'GET', relative_url: v}))),
        ];
        for (const value of values) {
            for (const written of [value, encodeURIComponent(value)]) {
                const url = `https://api.example/warm?urls=${written}&page=1`;
                assert.strictEqual(report_url(url), url);
            }
        }
    });
    it('should mask the secrets of links side by side in a value', function () {
        const items = [
            ['https://a.example/?w=1,https://u:SECRET@b.example/?w=2,//u:SECRET@c.example/', 'https://a.example/?w=1,https://***@b.example/?w=2,//***@c.example/'],
            ['https://a.example/?w=1,https://b.example/?token=SECRET,https://c.example/?w=3', 'https://a.example/?w=1,https://b.example/?token=***'],
            ['https://a.example/?w=9%,https://b.example/?token=SECRET', 'https://a.example/?w=9%,https://b.example/?token=***'],
            ['https://a.example/,https://u:SECRET@b.example/', 'https://a.example/,https://***@b.example/'],
            ['https://a.example/?w=1,https://b.example/?state={"password":"SECRET"}', 'https://a.example/?w=1,https://b.example/?state={"password":"***"}'],
            ['["https://a.example/?w=1","/b?token=SECRET","https://u:SECRET@c.example/?w=3"]', '["https://a.example/?w=1","/b?token=***","https://***@c.example/?w=3"]'],
        ];
        for (const [value, expected] of items) {
            assert.strictEqual(report_url(`https://api.example/warm?urls=${value}&page=1`), `https://api.example/warm?urls=${expected}&page=1`);
            assert.strictEqual(
                report_url(`https://api.example/warm?urls=${encodeURIComponent(value)}&page=1`),
                `https://api.example/warm?urls=${encodeURIComponent(expected)}&page=1`
            );
        }
    });
    it('should mask the request of an axios error with a response and keep the bounded body', function () {
        const config = {
            method: 'get',
            url: 'https://example.invalid/api?token=T_SECRET',
            headers: {Authorization: 'Bearer TOP_SECRET', Accept: 'text/plain'},
        };
        const error = {
            message: 'Request failed with status code 500',
            config,
            response: {status: 500, statusText: 'Internal Server Error', config, data: 'x'.repeat(20000)},
            stack: 'stack',
        };
        const out = format_error_report(error);
        assert.ok(!/SECRET/.test(out), out);
        assert.ok(out.includes('GET https://example.invalid/api?token=***'), out);
        assert.ok(out.includes('"Authorization": "***"'), out);
        assert.ok(out.includes('"Accept": "text/plain"'), out);
        assert.ok(out.includes('500 Internal Server Error'), out);
        assert.ok(out.includes('x'.repeat(10240)), out);
        assert.ok(!out.includes('x'.repeat(10241)), out);
    });
    describe('what led to an error', function () {
        it('should be reported down to the first cause', function () {
            const refused = Object.assign(new Error('connect ECONNREFUSED'), {code: 'ECONNREFUSED'});
            const report = report_json(new Error('import failed', {cause: new Error('query failed', {cause: refused})}));
            assert.strictEqual(report.cause.message, 'query failed');
            assert.strictEqual(report.cause.cause.message, 'connect ECONNREFUSED');
            assert.strictEqual(report.cause.cause.code, 'ECONNREFUSED');
            assert.ok(report.cause.cause.stack.length > 1);
        });
        it('should be reported when it is a text, and masked', function () {
            assert.deepStrictEqual(report_json(new Error('failed', {cause: 'https://joe:SECRET@a.invalid/'})).cause, {message: 'https://***@a.invalid/'});
        });
        it('should be reported for every error of an AggregateError', function () {
            const report = report_json(new AggregateError([new Error('mirror a: 404'), 'mirror b: timeout', null], 'all failed'));
            assert.strictEqual(report.message, 'all failed');
            assert.deepStrictEqual(report.errors.map(v => v.message), ['mirror a: 404', 'mirror b: timeout', 'null']);
        });
        it('should be reported with the answer when it is an axios error', function () {
            const report = report_json(new Error('sign-in failed', {cause: axios_error({data: {error: 'invalid_grant'}})}));
            assert.ok(report.cause.includes('GET https://example.invalid/token'), report.cause);
            assert.ok(report.cause.includes('    "error": "invalid_grant"'), report.cause);
        });
        it('should be reported after the stack of an axios error', function () {
            // A host with two addresses: before 1.21 axios copies no more than the empty message
            const refused = new AggregateError(['::1', '127.0.0.1'].map(v => new Error(`connect ECONNREFUSED ${v}:80`)));
            const copied = Object.assign(new axios.AxiosError('', 'ECONNREFUSED', {url: 'http://localhost/'}), {name: 'AggregateError', cause: refused});
            assert.deepStrictEqual(report_causes(copied).errors.map(v => v.message), ['connect ECONNREFUSED ::1:80', 'connect ECONNREFUSED 127.0.0.1:80']);
            // As the fetch adapter of axios has it
            const network = Object.assign(new axios.AxiosError('Network Error', 'ERR_NETWORK', {url: '/a'}), {cause: new Error('getaddrinfo ENOTFOUND')});
            assert.strictEqual(report_causes(network).cause.message, 'getaddrinfo ENOTFOUND');
        });
        it('should not be reported again when it is what axios copied', function () {
            const error = axios.AxiosError.from(new Error('socket hang up'), 'ECONNRESET', {url: '/a'});
            assert.strictEqual(error.cause.message, 'socket hang up');
            assert.ok(!format_error_report(error).includes('--- CAUSE ---'));
            error.cause.cause = error;
            assert.ok(!format_error_report(error).includes('--- CAUSE ---'));
            error.cause.cause = new Error('read ECONNRESET');
            assert.strictEqual(report_causes(error).cause.message, 'read ECONNRESET');
        });
        it('should be ten errors at most, of a long chain', function () {
            let error = new Error('the first');
            for (let i = 1; i < 20000; ++i) {
                error = new Error(`caused by ${i}`, {cause: error});
            }
            let count = 0;
            let report = report_json(error);
            for (; report.message; report = report.cause) {
                count++;
            }
            assert.deepStrictEqual([count, report], [10, '… and 1 more']);
        });
        it('should be ten errors at most, of many at once', function () {
            const errors = Array.from({length: 10000}, (v, i) => new Error(`item ${i}`));
            errors[0].cause = new Error('disk full');
            const report = report_json(new AggregateError(errors, 'import failed'));
            assert.deepStrictEqual(report.errors.map(v => v.message ?? v), [0, 1, 2, 3, 4, 5, 6, 7].map(v => `item ${v}`).concat('… and 9992 more'));
            assert.strictEqual(report.errors[0].cause.message, 'disk full');
        });
        it('should be given once when it leads back to itself', function () {
            const error = new Error('head');
            const tail = new Error('tail', {cause: error});
            error.cause = tail;
            error.errors = [error, tail];
            const {cause, errors} = report_json(error);
            assert.deepStrictEqual([cause.message, cause.cause, errors.length, errors[0].message], ['tail', undefined, 1, 'tail']);
        });
    });
    it('should report a thrown value that is no error', function () {
        assert.deepStrictEqual(report_json('upstream timeout'), {message: 'upstream timeout'});
        assert.deepStrictEqual(report_json(42), {message: '42'});
        assert.deepStrictEqual(report_json({status: 507, reason: 'disk full', password: 'SECRET'}), {
            message: 'n/a',
            value: {status: 507, reason: 'disk full', password: '***'},
        });
        assert.deepStrictEqual(report_json({id: 1n, message: 'lost'}), {message: 'lost', value: {id: '1', message: 'lost'}});
    });
    it('should mask the message, the code and the name of a thrown object, also when they are no texts', function () {
        const link = 'https://user:SECRET@db.invalid/';
        const values = [
            [{reason: 'expired', token: 'SECRET'}, {reason: 'expired', token: '***'}],
            [[link, 507], ['https://***@db.invalid/', 507]],
            [link, 'https://***@db.invalid/'],
            ['x'.repeat(20000), 'x'.repeat(20000)],
        ];
        for (const [value, expected] of values) {
            const {message, code, name, cause} = report_json({message: value, code: value, name: value, cause: {message: value}});
            assert.deepStrictEqual([message, code, name, cause.message], [expected, expected, expected, expected]);
        }
    });
    it('should report of a thrown object what it has room for', function () {
        const {value} = report_json({at: new Date(0), items: new Array(5000).fill(0), last: 1});
        assert.deepStrictEqual([value.at, value.items[0], value.items.at(-1), value.last, value['…']], ['1970-01-01T00:00:00.000Z', 0, '…', undefined, '…']);
        assert.ok(value.items.length < 2000, value.items.length);
        assert.strictEqual(report_json({text: 'x'.repeat(20000)}).value.text, `${'x'.repeat(10240)}…`);
        const loop = {status: 507};
        loop.self = [loop];
        assert.deepStrictEqual(report_json(loop).value, {status: 507, self: ['[Circular]']});
        const broken = Object.defineProperty({}, 'status', {enumerable: true, get: fail});
        assert.strictEqual(report_json(broken).value, 'n/a (This value was to be left alone)');
    });
    it('should not take an error with a config of its own for an axios error', function () {
        const report = report_json(Object.assign(new Error('pool is empty'), {code: 'E_POOL', config: {host: 'db'}}));
        assert.strictEqual(report.code, 'E_POOL');
        assert.strictEqual(report.message, 'pool is empty');
    });
    it('should report the answer that the error of another library has', function () {
        const response = {status: 403, statusText: 'Forbidden', data: {reason: 'quota', token: 'SECRET'}};
        const report = report_json(Object.assign(new Error('failed'), {code: 'E_API', response}));
        assert.strictEqual(report.code, 'E_API');
        assert.strictEqual(report.response.join('\n'), '403 Forbidden\n\n{\n    "reason": "quota",\n    "token": "***"\n}');
        // Of fetch(): its body is a stream
        assert.deepStrictEqual(report_json(Object.assign(new Error('failed'), {response: new Response('x', {status: 503})})).response, ['503', '', 'n/a']);
        // A body of its own under this name
        assert.strictEqual(report_json(Object.assign(new Error('failed'), {response: {status: 'error'}})).response, undefined);
    });
    it('should not break on a stack that is no text', function () {
        assert.deepStrictEqual(report_json(Object.assign(new Error('odd'), {stack: ['a', 'b']})).stack, ['a,b']);
    });
    describe('the answer of an axios error', function () {
        it('should be written as JSON when it is JSON', function () {
            const data = {error: 'invalid_grant', details: [{field: 'user', valid: false}]};
            assert.strictEqual(report_answer({data}), `401 Unauthorized\n\n${JSON.stringify(data, null, 4)}`);
            assert.strictEqual(report_answer({data: ['no', 'way']}), '401 Unauthorized\n\n[\n    "no",\n    "way"\n]');
        });
        it('should have its secrets masked, but not the code of the error', function () {
            const data = {code: 'E17', access_token: 'SECRET', next: 'https://a.invalid/?token=SECRET', user: {password: 'SECRET', name: 'joe'}};
            const masked = {code: 'E17', access_token: '***', next: 'https://a.invalid/?token=***', user: {password: '***', name: 'joe'}};
            assert.strictEqual(report_answer({data}), `401 Unauthorized\n\n${JSON.stringify(masked, null, 4)}`);
        });
        it('should have the code of the error in any spelling, and no cookie', function () {
            const data = {Code: 'NoSuchKey', CODE: 'E17', '@code': 'E18', headers: {Cookie: 'sid=SECRET', 'Set-Cookie': ['sid=SECRET; HttpOnly']}};
            const masked = {Code: 'NoSuchKey', CODE: 'E17', '@code': 'E18', headers: {Cookie: '***', 'Set-Cookie': '***'}};
            assert.strictEqual(report_answer({data}), `401 Unauthorized\n\n${JSON.stringify(masked, null, 4)}`);
        });
        it('should be there without a reason phrase', function () {
            assert.strictEqual(report_answer({statusText: '', data: 'expired'}), '401\n\nexpired');
            assert.strictEqual(report_answer({statusText: undefined, data: null}), '401\n\nn/a');
        });
        it('should be the text of a Buffer, and nothing of a stream', function () {
            assert.strictEqual(report_answer({data: Buffer.from('expired')}), '401 Unauthorized\n\nexpired');
            assert.strictEqual(report_answer({data: stream.Readable.from(['expired'])}), '401 Unauthorized\n\nn/a (a stream)');
        });
        it('should be there when only the error has a config', function () {
            assert.strictEqual(report_answer({data: {error: 'expired'}, config: undefined}), '401 Unauthorized\n\n{\n    "error": "expired"\n}');
        });
        it('should be cut when it is long', function () {
            assert.strictEqual(report_answer({data: {text: 'x'.repeat(20000)}}).length, '401 Unauthorized\n\n'.length + 10240);
        });
        it('should be looked at only as far as the report has room for', function () {
            const items = new Array(3000).fill(0);
            const names = Object.fromEntries(items.map((v, i) => [`n${i}`, v]));
            const beginnings = [items, names].map(v => JSON.stringify(v, null, 4).slice(0, 10240));

            // Whoever reads the last value fails
            Object.defineProperty(items, 2999, {get: fail});
            Object.defineProperty(names, 'n2999', {get: fail});
            assert.strictEqual(report_answer({data: items}), `401 Unauthorized\n\n${beginnings[0]}`);
            assert.strictEqual(report_answer({data: names}), `401 Unauthorized\n\n${beginnings[1]}`);
        });
        it('should not break the report when it is nested deep', function () {
            this.timeout(2000);

            // 92 KB; written out with its blanks, a gigabyte
            const data = JSON.parse(`${'{"a":'.repeat(4000)}[${'0,'.repeat(34000)}0]${'}'.repeat(4000)}`);
            assert.match(report_answer({data}), /^401 Unauthorized\n\n\{\n {4}"a": \{\n {8}"a": \{\n[^]{10000,}$/);
            const deeper = JSON.parse(`${'['.repeat(50000)}1${']'.repeat(50000)}`);
            assert.strictEqual(report_answer({data: deeper}).length, '401 Unauthorized\n\n'.length + 10240);
        });
        it('should not break the report when it is an object of an odd kind', function () {
            // Of querystring.parse(), for one: it has no prototype
            const data = Object.assign(Object.create(null), {error: 'expired'});
            assert.strictEqual(report_answer({data}), '401 Unauthorized\n\n{\n    "error": "expired"\n}');
            assert.strictEqual(report_answer({data: Object.create(data)}), '401 Unauthorized\n\nn/a (Cannot convert object to primitive value)');
        });
        it('should have its secrets masked when it says itself how it is written as JSON', function () {
            const data = {error: 'expired', token: 'SECRET'};
            data.toJSON = function () {
                return {...data};
            };
            assert.strictEqual(report_answer({data}), '401 Unauthorized\n\n{\n    "error": "expired",\n    "token": "***"\n}');
            assert.deepStrictEqual(report_json(data).value, {error: 'expired', token: '***'});
        });
        it('should not break the report when it cannot be written as JSON or as text', function () {
            const closed = {
                get pipe() {
                    throw new Error('No access');
                },
            };
            assert.strictEqual(report_answer({data: {toJSON: ignore}}), '401 Unauthorized\n\nn/a');
            assert.strictEqual(report_answer({data: Object.create(closed)}), '401 Unauthorized\n\nn/a (No access)');
        });
    });
});

function fail()
{
    throw new Error('This value was to be left alone');
}

function report_json(error)
{
    return JSON.parse(format_error_report(error));
}

// What the report on an axios error has after its CAUSE line
function report_causes(error)
{
    return JSON.parse(format_error_report(error).split('--- CAUSE ---')[1]);
}

// What the report has between its RESPONSE and its STACK line
function report_answer(response)
{
    return format_error_report(axios_error(response)).split('--- RESPONSE ---\n\n')[1].split('\n\n--- STACK ---')[0];
}

// The address of a failed request, as its report has it
function report_url(url)
{
    return format_error_report({message: 'failed', config: {method: 'get', url, headers: {}}}).split('--- REQUEST ---\n\nGET ')[1].split('\n')[0];
}

// `link` in JSON in a parameter of another link, and that one again
function nested_link(levels, link)
{
    let out = link;
    for (let level = 0; level < levels; ++level) {
        out = `https://example.com/?next=${encodeURIComponent(JSON.stringify({url: out}))}&page=1`;
    }
    return out;
}

function axios_error(response)
{
    const config = {method: 'get', url: 'https://example.invalid/token', headers: {}};
    return new axios.AxiosError('failed', 'ERR_BAD_REQUEST', config, null, {status: 401, statusText: 'Unauthorized', config, ...response});
}
