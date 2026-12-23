import { addISTDays, todayIST } from "../src/core/time";
import { serviceRest, serviceSelect } from "./helpers";

/**
 * App speed's times for the specs (`app_speed_times`, DATA-MODEL §9.z): three screens over two releases
 * whose numbers come after any other, so what this run's own phones send never outranks them. The same
 * rows every time, so specs side by side and a second run agree; they stay.
 */
const RELEASES = [
  { version: "v99.1.0", daysAgo: 9 },
  { version: "v99.2.0", daysAgo: 2 },
] as const;
const TIMES: Readonly<Record<string, readonly [before: number, now: number]>> = {
  "/calendar": [295, 340],
  "/clients/:id": [274, 280],
  "/tasks": [235, 220],
};

export async function seedAppSpeed(): Promise<void> {
  const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
  const rows = RELEASES.flatMap(({ version, daysAgo }, release) =>
    Object.entries(TIMES).map(([screen, times]) => ({
      org_id: org?.id,
      day: addISTDays(todayIST(), -daysAgo),
      version,
      screen,
      answer_ms: times[release],
      openings: 2_000,
    })),
  );
  await serviceRest("app_speed_times", {
    method: "POST",
    headers: { prefer: "resolution=merge-duplicates" },
    body: JSON.stringify(rows),
  });
}
