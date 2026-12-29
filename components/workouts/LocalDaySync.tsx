"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { localIsoDate } from "@/lib/workouts/sessionApi";

/**
 * The server page can't know the user's day, so this reloads it with `?today=` set to the
 * browser's date whenever the day it was rendered for differs (sessions are dated the same way).
 */
export function LocalDaySync({ path, today }: { path: string; today: string }) {
  const router = useRouter();
  useEffect(() => {
    const localToday = localIsoDate(new Date());
    if (localToday !== today) router.replace(`${path}?today=${localToday}`);
  }, [path, today, router]);
  return null;
}
