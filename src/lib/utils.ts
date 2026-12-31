import { clsx, type ClassValue } from "clsx";
import dayjs from "dayjs";
import { twMerge } from "tailwind-merge";
import customParseFormat from "dayjs/plugin/customParseFormat";
import duration from "dayjs/plugin/duration";
import isBetween from "dayjs/plugin/isBetween";

dayjs.extend(isBetween);
dayjs.extend(duration);
dayjs.extend(customParseFormat);

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

interface IProps {
  object: any;
  propertyName: string;
  filter_from: Date;
  filter_to: Date;
  filterDate?: boolean;
  includeEnd?: boolean;
}

const timestampByDate = new Map<string, number>();

/** Reading a date is slow and the same records are read again and again, so each text is only read once. */
export const toTimestamp = (date: unknown): number => {
  if (typeof date !== "string") return dayjs(date as Date).valueOf();
  let timestamp = timestampByDate.get(date);
  if (timestamp === undefined) {
    if (timestampByDate.size > 100_000) timestampByDate.clear();
    timestamp = dayjs(date).valueOf();
    timestampByDate.set(date, timestamp);
  }
  return timestamp;
};

/**
 * Sorts a list by date once and returns a function that picks the records of a period.
 * Use it when the same list is split into many days or months.
 */
export const createDateFilter = <T>(object: T[] | null | undefined, propertyName: string) => {
  const entries = (Array.isArray(object) ? object : [])
    .map((item) => ({ item, date: (item as Record<string, unknown> | null)?.[propertyName] }))
    .filter(({ date }) => date)
    .map(({ item, date }) => ({ item, time: toTimestamp(date) }))
    .sort((a, b) => a.time - b.time);

  // The end is exclusive by default so a record at exactly 11:00 AM belongs only to the day that starts then.
  return (filterFrom: unknown, filterTo: unknown, includeEnd = false): T[] => {
    const from = Math.floor(toTimestamp(filterFrom) / 1000);
    const to = Math.floor(toTimestamp(filterTo) / 1000);
    return entries
      .filter(({ time }) => {
        const second = Math.floor(time / 1000);
        return second >= from && (includeEnd ? second <= to : second < to);
      })
      .map(({ item }) => item);
  };
};

export const filterObject = ({
  object = [],
  filter_from,
  filter_to,
  propertyName,
  includeEnd = false,
}: IProps) => createDateFilter(object as IProps["object"][], propertyName)(filter_from, filter_to, includeEnd);

export const parseAmount = (amount: unknown): number => {
  const parsed = Number.parseFloat(String(amount ?? ""));
  return Number.isFinite(parsed) ? parsed : 0;
};

export const roundToCentavos = (amount: number): number => Math.round(amount * 100) / 100;

export const getTotalAmount = (arr: readonly object[] | null = [], propertyName = "amount"): number =>
  roundToCentavos((arr || []).reduce((acc, item) => acc + parseAmount((item as Record<string, unknown>)?.[propertyName]), 0));

export const convertCurrency = (amount = 0, isPHP = true) => {
  return amount
    .toLocaleString("en-PH", {
      style: "currency",
      currency: "PHP",
      currencyDisplay: isPHP ? "code" : "symbol",
    })
    .replace(/\u00A0/g, " "); // Replace non-breaking space with normal space
};
