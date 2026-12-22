Returns the first element of the array for which `read(item)` is maximized.
If multiple elements have the same maximal weight, the earliest one is returned.
Elements with no weight (`undefined`, `null`, `NaN`, an invalid date) are passed
over; when no element has one, the result is `null`.
