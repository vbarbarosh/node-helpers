const fs = require('fs');
const http = require('http');
const https = require('https');

async function http_put_file(url, file, options = {})
{
    // With both, a server that goes by the length takes a part of the file for
    // another request
    const header = Object.keys(options.headers ?? {}).find(v => v.toLowerCase() === 'transfer-encoding');
    if (header) {
        throw new Error(`The file is sent with its Content-Length, without a ${header} header`);
    }

    // Opened once: a moment later there may be another file at this path.
    // O_NONBLOCK is for a FIFO: it would not open until somebody writes to it
    const handle = await fs.promises.open(file, fs.constants.O_RDONLY | fs.constants.O_NONBLOCK);
    try {
        const stat = await handle.stat();
        if (!stat.isFile()) {
            throw new Error(`Not a regular file: ${file}`);
        }
        const size = stat.size;
        if (size === 0) {
            // The files of /proc say 0 as well, and would be uploaded empty
            const {bytesRead} = await handle.read(Buffer.alloc(1));
            if (bytesRead) {
                throw new Error(`The size of the file is 0, but it is not empty: ${file}`);
            }
        }
        return await send(url, file, handle, size, options);
    }
    finally {
        await handle.close();
    }
}

function send(url, file, handle, total, options)
{
    // <?xml version="1.0" encoding="UTF-8"?>
    // <Error>
    //   <Code>NotImplemented</Code>
    //   <Message>A header you provided implies functionality that is not implemented</Message>
    //   <Header>Transfer-Encoding</Header>
    //   <RequestId>XXXXXXXXXX</RequestId>
    //   <HostId>YYYYYYYYYYYYYYYYYYYYYYYYYYYYYYY</HostId>
    // </Error>

    return new Promise(function (resolve, reject) {
        const chunks = [];
        const request_options = {
            method: 'PUT',
            headers: {...options.headers, 'Content-Length': total},
            timeout: options.timeout,
            signal: options.signal,
        };
        const request = (url.startsWith('http:') ? http : https).request(url, request_options, function (response) {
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
                }
                // The answer may come before the whole file was sent, and Node
                // sends no more of it then
                if (!request.writableFinished) {
                    request.destroy();
                }
            });
        });
        request.on('error', reject);

        // Node only tells that nothing has moved for so long, and goes on waiting.
        // It tells it without a `timeout` too: its agents have one of 5 seconds
        if (options.timeout !== undefined) {
            // Set once more: Node takes a `timeout` like its agent's own for set
            // already, and a connection kept from before may have less
            request.setTimeout(options.timeout, function () {
                const error = new Error(`timeout of ${options.timeout}ms exceeded`);
                error.code = 'ECONNABORTED'; // as axios has it
                reject(error);
                request.destroy();
            });
        }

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
        if (total === 0) {
            request.end();
            return;
        }
        // The file may change meanwhile. A server takes what comes after `total`
        // bytes for the next request, and waits for ever for what is missing
        const rs = fs.createReadStream(file, {fd: handle, start: 0, end: total - 1});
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
    });
}

module.exports = http_put_file;
