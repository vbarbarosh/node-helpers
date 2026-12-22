const fs = require('fs');
const fs_size = require('./fs_size');
const http = require('http');
const https = require('https');

async function http_put_file(url, file, options = {})
{
    // <?xml version="1.0" encoding="UTF-8"?>
    // <Error>
    //   <Code>NotImplemented</Code>
    //   <Message>A header you provided implies functionality that is not implemented</Message>
    //   <Header>Transfer-Encoding</Header>
    //   <RequestId>XXXXXXXXXX</RequestId>
    //   <HostId>YYYYYYYYYYYYYYYYYYYYYYYYYYYYYYY</HostId>
    // </Error>

    const total = await fs_size(file);
    return new Promise(function (resolve, reject) {
        const chunks = [];
        const request = (url.startsWith('http:') ? http : https).request(url, {method: 'PUT', headers: {...options.headers, 'Content-Length': total}}, function (response) {
            response.on('error', reject);
            if (options.progress_download) {
                const total_download = response.headers['content-length'] ? parseInt(response.headers['content-length']) : null;
                let ready = 0;
                response.on('data', function (chunk) {
                    const delta = chunk.length;
                    ready += delta;
                    options.progress_download(delta, ready, total_download);
                });
            }
            response.on('data', function (chunk) {
                chunks.push(chunk);
            });
            response.on('end', function () {
                if (response.statusCode >= 200 && response.statusCode < 300) {
                    resolve({request, response, data: Buffer.concat(chunks)});
                }
                else {
                    reject(new Error(`${response.statusCode} ${response.statusMessage}\n\n${Buffer.concat(chunks).toString('utf8')}`));
                    // A refusal may come before the whole file was sent
                    request.destroy();
                }
            });
        });
        request.on('error', reject);
        // https://stackoverflow.com/a/39492211/1478566
        if (options.progress_upload) {
            let prev = 0;
            request.on('drain', function () {
                const ready = request.socket.bytesWritten;
                const delta = ready - prev;
                options.progress_upload(delta, ready, total);
                prev = ready;
            });
        }
        // The file may change meanwhile. A server takes what comes after `total`
        // bytes for the next request, and waits for ever for what is missing
        const rs = fs.createReadStream(file, {end: Math.max(total - 1, 0)});
        rs.on('end', function () {
            if (rs.bytesRead !== total) {
                request.destroy(new Error(`The file changed during the upload: ${rs.bytesRead} bytes read, not ${total}`));
            }
        });
        rs.on('error', function (error) {
            reject(error);
            request.destroy();
        });
        rs.pipe(request);
        // pipe() leaves the file open when the upload breaks off, and an open
        // file keeps its place on the disk even after it was deleted
        request.on('close', () => rs.destroy());
    });
}

module.exports = http_put_file;
