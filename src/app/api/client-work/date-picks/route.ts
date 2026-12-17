import { backgroundGet } from "@/core/http/background-route";
import { assertPermission } from "@/core/permissions/server";
import { formatIST, istDayStart, nextWorkingDays, todayIST } from "@/core/time";
import { getSettings, listHolidays } from "@/modules/settings";

/**
 * Set dates' quick picks (v3.16 "Dates first"): the next 3 working days after today, from Settings
 * (the weekly days off and the holidays), read as the dialog opens. A background call (ARCHITECTURE
 * §4.4): the dialog's effect sends it, never a server action, and no page reads the calendar for it.
 * Whoever may set dates (`projects.manage`).
 */
export const dynamic = "force-dynamic";

export const GET = backgroundGet(async () => {
  await assertPermission("projects.manage");
  const [settings, holidays] = await Promise.all([getSettings(), listHolidays()]);
  const days = nextWorkingDays(
    todayIST(),
    { weeklyOffDays: settings.weeklyOffDays, holidays: holidays.map((holiday) => holiday.date) },
    3,
  );
  return days.map((date) => ({ date, label: formatIST(istDayStart(date), "EEE d MMM") }));
});
