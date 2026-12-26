import { bookingPath } from "../shared/booking";

if (location.pathname === bookingPath || location.pathname === bookingPath + "/") {
  // Never pass an old invitation fragment to the calendar on this page.
  if (location.hash) history.replaceState(null, "", location.pathname + location.search);
  void import("./suspension");
} else {
  void import("./main");
}
