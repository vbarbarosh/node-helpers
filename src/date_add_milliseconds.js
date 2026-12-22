function date_add_milliseconds(date, milliseconds)
{
    // Not setMilliseconds(): it goes through the local time, which comes twice
    // when the clock is set back, and then leads to the wrong instant. Rounded:
    // 2.01*1000 is 2009.9999999999998, and setTime() cuts the fraction off
    date.setTime(Math.round(date.getTime() + Number(milliseconds)));
    return date;
}

module.exports = date_add_milliseconds;
