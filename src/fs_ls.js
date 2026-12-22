const Promise = require('bluebird');
const fs_fi = require('./fs_fi');
const fs_path_join = require('./fs_path_join');
const fs_readdir = require('./fs_readdir');
const ignore_enoent = require('./ignore_enoent');

/**
 * @deprecated Deprecated in favor or fs_list
 */
async function fs_ls(pathname = '.')
{
    const fi = await fs_fi(pathname);
    if (fi.isDirectory()) {
        const names = await fs_readdir(pathname);
        const rows = await Promise.all(names.map(v => fs_fi(fs_path_join(pathname, v)).catch(ignore_enoent)));
        // Without the entries that were removed in the meantime
        return rows.filter(v => v);
    }
    return [fi];
}

module.exports = fs_ls;
