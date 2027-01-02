import Link from "next/link";

const DECEMBER = 11; // Date.getMonth()

/** Whether the dashboard shows the Wrapped banner: in December (James, 2026-12-11). */
export function isWrappedSeason(today: Date): boolean {
  return today.getMonth() === DECEMBER;
}

/** A December dashboard banner linking to this year's Wrapped. */
export function WrappedBanner({ today = new Date() }: { today?: Date }) {
  if (!isWrappedSeason(today)) return null;
  return (
    <Link
      href="/wrapped?preset=thisYear"
      className="block rounded-2xl bg-gradient-to-r from-emerald-600 to-slate-900 px-5 py-4 text-white font-semibold hover:opacity-90"
    >
      Your {today.getFullYear()} Wrapped is ready →
    </Link>
  );
}
