const quebecClock = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** The date and time fields are wall-clock values in Québec, wherever the visitor is. */
export function restaurantWindow(now = new Date()) {
  const { year, month, day, hour, minute } = Object.fromEntries(
    quebecClock.formatToParts(now).map(({ type, value }) => [type, value]),
  );
  const today = `${year}-${month}-${day}`;
  // Two years after a leap day, February ends on the 28th.
  const lastDay = month === "02" && day === "29" ? "28" : day;
  return { today, latest: `${Number(year) + 2}-${month}-${lastDay}`, time: `${hour}:${minute}` };
}

export function restaurantTimeError(date: string, time: string, now = new Date()) {
  const window = restaurantWindow(now);
  if (date < window.today || date > window.latest)
    return "Choisis une date entre aujourd’hui et dans deux ans.";
  if (date === window.today && time <= window.time)
    return "Cette heure est déjà passée à Québec. Choisis une heure plus tard ou une autre date.";
  return "";
}
