function object_defaults(obj, defaults)
{
    Object.entries(defaults).forEach(function ([key, value]) {
        if (key in Object.prototype && !Object.hasOwn(obj, key)) {
            // Every object inherits a `constructor`: that does not fill the key
            Object.defineProperty(obj, key, {value, configurable: true, enumerable: true, writable: true});
        }
        else if (obj[key] === undefined) {
            obj[key] = value;
        }
    });
    return obj;
}

module.exports = object_defaults;
