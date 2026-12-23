Shallow directory listing: resolves with an array of `fs_fi` info objects for the direct
entries of `pathname` (the directory itself is not included).
A non-directory pathname yields `[fi]` of itself.
Entry pathnames are `pathname` joined with each name, so they stay relative if the input is relative.
An entry that is removed while the folder is being read is left out, here and in the other
listings (`fs_find`, `fs_list_deep`, `fs_lsr`). A folder that turns into a file meanwhile fails
these three with `ENOTDIR`. A name that is not UTF-8 fails the call: Node cannot find such a file
by its name, and it should not go missing in silence.
See `fs_list_deep` and `fs_find` for recursive variants.
