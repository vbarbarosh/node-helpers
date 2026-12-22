function date_add_milliseconds(date, milliseconds)
{
    const amount = Number(milliseconds);
    if (!Number.isFinite(amount)) {
        // The date would become an invalid one, which is never over: it is
        // neither less nor greater than any other
        throw new Error('The amount of time should be a finite number.');
    }
    // Not setMilliseconds(): it goes through the local time, which comes twice
    // when the clock is set back, and then leads to the wrong instant. Rounded:
    // 2.01*1000 is 2009.9999999999998, and setTime() cuts the fraction off
    date.setTime(Math.round(date.getTime() + amount));
    return date;
}

module.exports = date_add_milliseconds;
