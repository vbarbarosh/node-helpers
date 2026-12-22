const fs_lstat = require('./fs_lstat');
const fs_path_basename = require('./fs_path_basename');
const fs_path_dirname = require('./fs_path_dirname');
const fs_path_resolve = require('./fs_path_resolve');
const fs_readlink = require('./fs_readlink');

async function fs_fi(pathname)
{
    const basename = fs_path_basename(pathname);
    const fi = await fs_lstat(pathname);
    fi.pathname = pathname;
    fi.basename = basename;
    flags(fi);
    if (fi.isSymbolicLink()) {
        fi.target = null;
        fi.target_fi = null;
        try {
            fi.target = await fs_readlink(fi.pathname);
        }
        catch (error) {
            // Something else may have taken the place of the link since lstat
            if (error.code === 'EINVAL' && !(await fs_lstat(pathname)).isSymbolicLink()) {
                return fs_fi(pathname);
            }
            // A link that cannot be read is an entry all the same. ENOENT goes
            // on: here it is the link itself that has been removed
            if (!['EACCES', 'EINVAL', 'EPERM'].includes(error.code)) {
                throw error;
            }
            return fi;
        }
        try {
            const target_pathname = fs_path_resolve(fs_path_dirname(pathname), fi.target);
            fi.target_fi = await fs_lstat(target_pathname);
            fi.target_fi.pathname = target_pathname;
            fi.target_fi.basename = fs_path_basename(target_pathname);
            flags(fi.target_fi);
        }
        catch (error) {
            if (!['ENOENT', 'ENOTDIR', 'ELOOP', 'EACCES', 'EPERM'].includes(error.code)) {
                throw error;
            }
            // A symlink that is broken, or leads where this process may not
            // look, is a legitimate directory entry: report it with
            // target_fi = null instead of failing the whole listing
            // (fs_find, fs_list, fs_ls, fs_lsr, fs_list_deep).
            fi.target_fi = null;
        }
    }
    return fi;
}

function flags(fi)
{
    const tmp = [];
    if (fi.isFile()) {
        tmp.push('is_file');
    }
    if (fi.isDirectory()) {
        tmp.push('is_directory');
    }
    if (fi.isBlockDevice()) {
        tmp.push('is_block_device');
    }
    if (fi.isCharacterDevice()) {
        tmp.push('is_character_device');
    }
    if (fi.isSymbolicLink()) {
        tmp.push('is_symbolic_link');
    }
    if (fi.isFIFO()) {
        tmp.push('is_fifo');
    }
    if (fi.isSocket()) {
        tmp.push('is_socket');
    }
    fi.flags = tmp;
    fi.flags_map = {};
    tmp.forEach(key => fi.flags_map[key] = true);
}

module.exports = fs_fi;
