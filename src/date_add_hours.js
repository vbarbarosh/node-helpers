const date_add_milliseconds = require('./date_add_milliseconds');

function date_add_hours(date, hours)
{
    return date_add_milliseconds(date, hours*60*60*1000);
}

module.exports = date_add_hours;
