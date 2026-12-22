const Promise = require('bluebird');
const fs_fi = require('./fs_fi');
const fs_path_join = require('./fs_path_join');
const fs_readdir = require('./fs_readdir');
const ignore_enoent = require('./ignore_enoent');

/**
 * @deprecated Deprecated in favor or fs_walk
 */
async function fs_lsr(pathname = '.')
{
    const fi = await fs_fi(pathname);
    const ret = [fi];
    if (fi.isDirectory()) {
        fi.content_size = 0;
        const names = await fs_readdir(pathname);
        const all = await Promise.all(names.map(v => fs_lsr(fs_path_join(pathname, v)).catch(ignore_enoent)));
        // Without the entries that were removed in the meantime
        for (const rows of all.filter(v => v)) {
            // Not push(...rows): a call takes some 125,000 arguments at most
            for (const row of rows) {
                ret.push(row);
            }
            fi.content_size += rows[0].content_size;
        }
    }
    else {
        fi.content_size = fi.isFile() ? fi.size : 0;
    }
    return ret;
}

module.exports = fs_lsr;
