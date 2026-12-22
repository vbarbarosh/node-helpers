const date_add_milliseconds = require('./date_add_milliseconds');

function date_add_minutes(date, minutes)
{
    return date_add_milliseconds(date, minutes*60*1000);
}

module.exports = date_add_minutes;
