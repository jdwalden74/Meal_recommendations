import { activitySource } from "@/lib/stats/activitySource";
import { cookbookSource } from "@/lib/stats/cookbookSource";
import { mealsSource } from "@/lib/stats/mealsSource";
import { ratingsSource } from "@/lib/stats/ratingsSource";
import { registerSource } from "@/lib/stats/registry";
import type { StatsDataSource } from "@/lib/stats/types";
import { workoutsSource } from "@/lib/stats/workoutsSource";

// Every stats source, registered once on import, in the order their stats are returned.
const SOURCES: StatsDataSource<unknown>[] = [mealsSource, ratingsSource, cookbookSource, workoutsSource, activitySource];
SOURCES.forEach(registerSource);

export const STATS_SOURCE_IDS = SOURCES.map((source) => source.id);
