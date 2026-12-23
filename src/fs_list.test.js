const assert = require('assert');
const fs = require('fs');
const fs_find = require('./fs_find');
const fs_list = require('./fs_list');
const fs_list_deep = require('./fs_list_deep');
const fs_ls = require('./fs_ls');
const fs_lsr = require('./fs_lsr');
const fs_path_dirname = require('./fs_path_dirname');
const fs_path_join = require('./fs_path_join');
const fs_tempdir = require('./fs_tempdir');

const {lstat, readdir} = fs.promises;

for (const listing of [fs_list, fs_ls, fs_find, fs_list_deep, fs_lsr]) {
    const is_deep = ![fs_list, fs_ls].includes(listing);

    describe(`${listing.name}: a folder that changes, and what may not be read`, function () {
        it('should leave out a file that is removed before it is examined', async function () {
            await with_files(['a.txt', 'gone.txt', 'z.txt'], async function (d) {
                fs.promises.lstat = async function (path, ...args) {
                    if (path.endsWith('gone.txt')) {
                        fs.rmSync(path);
                    }
                    return lstat(path, ...args);
                };
                assert.deepStrictEqual(await basenames(d), ['a.txt', 'z.txt']);
            });
        });
        it('should leave out a link that is removed before it is read', async function () {
            await with_files(['a.txt'], async function (d) {
                const link = fs_path_join(d, 'gone');
                fs.symlinkSync('a.txt', link);
                fs.promises.lstat = async function (path, ...args) {
                    const fi = await lstat(path, ...args);
                    if (path === link) {
                        fs.rmSync(link);
                    }
                    return fi;
                };
                assert.deepStrictEqual(await basenames(d), ['a.txt']);
            });
        });
        it('should list a file that takes the place of a link before that is read', async function () {
            await with_files(['a.txt'], async function (d) {
                const link = fs_path_join(d, 'changed');
                fs.symlinkSync('a.txt', link);
                fs.promises.lstat = async function (path, ...args) {
                    const fi = await lstat(path, ...args);
                    if (path === link && fi.isSymbolicLink()) {
                        fs.rmSync(link);
                        fs.writeFileSync(link, '');
                    }
                    return fi;
                };
                const changed = (await listing(d)).find(v => v.basename === 'changed');
                assert.deepStrictEqual(changed.flags, ['is_file']);
            });
        });
        it('should list a link with its text when it was something else for a moment', async function () {
            await with_files(['a.txt'], async function (d) {
                let count = 0;

                const link = fs_path_join(d, 'changed');
                fs.symlinkSync('a.txt', link);
                fs.promises.lstat = async function (path, ...args) {
                    if (path !== link) {
                        return lstat(path, ...args);
                    }
                    count += 1;
                    if (count > 1) {
                        fs.rmSync(link);
                        fs.symlinkSync('a.txt', link);
                    }
                    const fi = await lstat(path, ...args);
                    if (count === 1) {
                        fs.rmSync(link);
                        fs.writeFileSync(link, '');
                    }
                    return fi;
                };
                const changed = (await listing(d)).find(v => v.basename === 'changed');
                assert.deepStrictEqual([changed.flags, changed.target], [['is_symbolic_link'], 'a.txt']);
            });
        });
        if (is_deep) {
            it('should leave out a folder that is removed before it is read', async function () {
                await with_files(['a.txt', 'gone/b.txt', 'stays/c.txt'], async function (d) {
                    fs.promises.readdir = async function (path, ...args) {
                        if (path.endsWith('gone')) {
                            fs.rmSync(path, {recursive: true});
                        }
                        return readdir(path, ...args);
                    };
                    assert.deepStrictEqual(await basenames(d), ['a.txt', 'c.txt', 'stays']);
                });
            });
        }
        it('should list a link whose target may not be examined', async function () {
            await with_files(['a.txt'], async function (d) {
                fs.symlinkSync('/closed/file', fs_path_join(d, 'link'));
                fs.promises.lstat = async function (path, ...args) {
                    if (path === '/closed/file') {
                        throw Object.assign(new Error('EACCES: permission denied'), {code: 'EACCES'});
                    }
                    return lstat(path, ...args);
                };
                assert.deepStrictEqual(await basenames(d), ['a.txt', 'link']);
                const link = (await listing(d)).find(v => v.basename === 'link');
                assert.strictEqual(link.target, '/closed/file');
                assert.strictEqual(link.target_fi, null);
            });
        });
        it('should list a link that cannot be read', async function () {
            await with_files(['a.txt', 'link'], async function (d) {
                fs.promises.lstat = async function (path, ...args) {
                    const fi = await lstat(path, ...args);
                    if (path.endsWith('link')) {
                        // A file: reading it as a link fails with EINVAL
                        fi.mode = fs.constants.S_IFLNK;
                    }
                    return fi;
                };
                const link = (await listing(d)).find(v => v.basename === 'link');
                assert.strictEqual(link.target, null);
                assert.strictEqual(link.target_fi, null);
            });
        });
        it('should fail on a name that is not UTF-8 instead of leaving it out', async function () {
            await with_files(['a.txt'], async function (d) {
                try {
                    fs.writeFileSync(Buffer.concat([Buffer.from(`${d}/caf`), Buffer.from([0xe9])]), '');
                }
                catch (error) {
                    // a file system that takes only UTF-8 names
                    this.skip();
                }
                await assert.rejects(listing(d), {code: 'ENOENT'});
            }.bind(this));
        });
        it('should fail when the folder itself is not there', async function () {
            await with_files([], async function (d) {
                await assert.rejects(listing(fs_path_join(d, 'none')), {code: 'ENOENT'});
            });
        });

        // The names in a listing, without the folder itself
        async function basenames(dir) {
            const rows = await listing(dir);
            return rows.filter(v => v.pathname !== dir).map(v => v.basename).sort();
        }
    });
}

async function with_files(names, fn)
{
    await fs_tempdir(async function (d) {
        const dir = fs_path_join(d, 'w');
        fs.mkdirSync(dir);
        for (const name of names) {
            const file = fs_path_join(dir, name);
            fs.mkdirSync(fs_path_dirname(file), {recursive: true});
            fs.writeFileSync(file, name);
        }
        try {
            await fn(dir);
        }
        finally {
            // Before the folder is removed: that reads it as well
            Object.assign(fs.promises, {lstat, readdir});
        }
    });
}
