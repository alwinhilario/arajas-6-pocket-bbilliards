import dayjs from "dayjs";
import { getEffectiveOutTime } from "./time-utils";
import type { TTableOptsData } from "./types";

export type TableStatus = "free" | "open" | "playing" | "ending" | "over";

const ENDING_SOON_MS = 15 * 60_000;

export const STATUS_CLASSES: Record<TableStatus, string> = {
  free: "border-border bg-card text-muted-foreground",
  open: "border-blue-700 bg-blue-700 text-white hover:bg-blue-700",
  playing: "border-primary bg-primary text-primary-foreground",
  ending: "border-[#ffc800] bg-[#ffc800] font-semibold text-black hover:bg-[#ffc800]",
  over: "border-[#cf2324] bg-[#cf2324] text-white hover:bg-[#cf2324]",
};

export const getTableStatus = (
  table: Pick<TTableOptsData, "in" | "out" | "is_open_time">,
  now: number,
): { status: TableStatus; remainingMs: number } => {
  if (!table.in && !table.out) return { status: "free", remainingMs: Number.POSITIVE_INFINITY };
  if (table.is_open_time || !table.out) return { status: "open", remainingMs: Number.POSITIVE_INFINITY };

  const remainingMs = getEffectiveOutTime(table.in || "", table.out).diff(dayjs(now));
  if (remainingMs <= 0) return { status: "over", remainingMs };
  return { status: remainingMs < ENDING_SOON_MS ? "ending" : "playing", remainingMs };
};

export const formatRemaining = (status: TableStatus, remainingMs: number) => {
  if (status === "free") return "Available";
  if (status === "open") return "Open time";
  if (status === "over") return "Time's up";

  const minutes = Math.floor(remainingMs / 60_000);
  if (minutes < 1) return "under 1 min left";
  const hours = Math.floor(minutes / 60);
  return `${hours > 0 ? `${hours}h ` : ""}${minutes % 60}m left`;
};
