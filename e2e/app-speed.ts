import { addISTDays, todayIST } from "../src/core/time";
import { serviceRest, serviceSelect } from "./helpers";

/**
 * App speed's times for the specs (`app_speed_times`, DATA-MODEL §9.z): three screens over two releases
 * whose numbers come after any other, so what this run's own phones send never outranks them. The same
 * rows every time, so specs side by side and a second run agree; they stay. And one screen no release has
 * twenty openings of: a few in each of four, together 28 in the last 7 days. The laptops' stand in a table of
 * their own (`app_speed_laptop_times`): three screens, faster, over the same two releases.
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

const LAPTOP_TIMES: typeof TIMES = {
  "/calendar": [180, 190],
  "/tasks": [140, 147],
  "/today": [120, 113],
};

const TOGETHER = {
  screen: "/settings/job-titles",
  versions: ["v98.1.0", "v98.2.0", "v98.3.0", "v98.4.0"],
  openings: 7,
  ms: 195,
} as const;

export async function seedAppSpeed(): Promise<void> {
  const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
  const opened = (
    daysAgo: number,
    version: string,
    screen: string,
    ms: number,
    openings: number,
  ) => ({
    org_id: org?.id,
    day: addISTDays(todayIST(), -daysAgo),
    version,
    screen,
    answer_ms: ms,
    openings,
  });
  const often = (all: typeof TIMES) =>
    Object.entries(all).flatMap(([screen, times]) =>
      RELEASES.map(({ version, daysAgo }, release) =>
        opened(daysAgo, version, screen, times[release]!, 2_000),
      ),
    );
  const phones = [
    ...often(TIMES),
    ...TOGETHER.versions.map((version, daysAgo) =>
      opened(daysAgo, version, TOGETHER.screen, TOGETHER.ms, TOGETHER.openings),
    ),
  ];
  const tables = { app_speed_times: phones, app_speed_laptop_times: often(LAPTOP_TIMES) };
  for (const [table, rows] of Object.entries(tables)) {
    await serviceRest(table, {
      method: "POST",
      headers: { prefer: "resolution=merge-duplicates" },
      body: JSON.stringify(rows),
    });
  }
}
