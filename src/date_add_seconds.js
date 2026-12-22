const date_add_milliseconds = require('./date_add_milliseconds');

function date_add_seconds(date, seconds)
{
    return date_add_milliseconds(date, seconds*1000);
}

module.exports = date_add_seconds;
