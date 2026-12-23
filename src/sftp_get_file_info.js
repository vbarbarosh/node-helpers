const Promise = require('bluebird');
const ignore = require('./ignore');
const sftp_connect = require('./sftp_connect');
const url_parse = require('./url_parse');
const waitcb = require('./waitcb');

async function sftp_get_file_info(url, {user_friendly_status = ignore, fingerprint} = {})
{
    // Decoded: a URL has a blank as %20. A % that encodes nothing stays
    const pathname = url_parse(url).pathname.replace(/(%[0-9a-f]{2})+/gi, v => decodeURIComponent(v));

    user_friendly_status('Establishing connection...');
    const conn = await sftp_connect(url, {fingerprint});
    try {
        user_friendly_status('Asking for an sftp service...');
        const sftp = await waitcb(cb => conn.sftp(cb));

        user_friendly_status('Requesting file info...');
        const [stat, lstat] = await Promise.all([
            waitcb(cb => sftp.stat(pathname, cb)),
            waitcb(cb => sftp.lstat(pathname, cb)),
        ]);

        // A server may leave the type out: only what is surely a file has no list
        const readdir = stat.isFile() ? null : await waitcb(cb => sftp.readdir(pathname, cb));
        return {
            stat,
            lstat,
            readdir,
        };
    }
    finally {
        conn.end();
    }
}

module.exports = sftp_get_file_info;
