import dayjs from "dayjs";
import type { TLockerEntry, TLockerList, TLockerPayment } from "@/components/me/tables/types";

export const LOCKER_STORAGE_KEY = "locker_list";

export type TLockerPaymentRecord = TLockerPayment & {
  lockerId: string;
  userName: string;
  lockerNo: string;
  date: string;
};

export const flattenLockerPayments = (lockers: TLockerList): TLockerPaymentRecord[] =>
  (Array.isArray(lockers) ? lockers : []).flatMap((locker) =>
    (Array.isArray(locker?.payments) ? locker.payments : []).map((payment) => ({
      ...payment,
      lockerId: locker.id,
      userName: locker.userName,
      lockerNo: locker.lockerNo,
      date: payment.paidAt,
    })),
  );

export const getLockerPaidMonths = (entry: Pick<TLockerEntry, "payments">): number =>
  (entry.payments || []).reduce((total, payment) => total + (Number(payment.months) || 0), 0);

export const getLockerTotalPaidAmount = (entry: Pick<TLockerEntry, "payments">): number =>
  (entry.payments || []).reduce((total, payment) => total + (Number.parseFloat(payment.amount) || 0), 0);

export const getLockerNextDeadline = (createdDate: string, paidMonths: number): dayjs.Dayjs => {
  const parsedStart = dayjs(createdDate);
  const start = (parsedStart.isValid() ? parsedStart : dayjs()).startOf("day");
  return start.add(1 + Math.max(0, paidMonths), "month");
};

export const getLockerCurrentDeadline = (
  entry: Pick<TLockerEntry, "createdDate" | "payments">,
): dayjs.Dayjs => {
  const payments = entry.payments || [];
  const lastPayment = payments[payments.length - 1];
  if (lastPayment?.coveredUntil) {
    const parsed = dayjs(lastPayment.coveredUntil);
    if (parsed.isValid()) return parsed.startOf("day");
  }
  return getLockerNextDeadline(entry.createdDate, getLockerPaidMonths(entry));
};

export const getLockerBillingSummary = (
  entry: Pick<TLockerEntry, "createdDate" | "payments">,
  referenceDate: dayjs.Dayjs | Date | string = dayjs(),
) => {
  const paidMonths = getLockerPaidMonths(entry);
  const totalPaidAmount = getLockerTotalPaidAmount(entry);
  const nextDeadline = getLockerCurrentDeadline(entry);
  const today = dayjs(referenceDate).startOf("day");
  const daysDelayed = today.isAfter(nextDeadline, "day") ? today.diff(nextDeadline, "day") : 0;

  let monthsOverdue = 0;
  if (daysDelayed > 0) {
    const wholeMonths = today.diff(nextDeadline, "month");
    const hasExtraDays = today.isAfter(nextDeadline.add(wholeMonths, "month"), "day");
    monthsOverdue = Math.max(1, wholeMonths + (hasExtraDays ? 1 : 0));
  }

  return {
    paidMonths,
    totalPaidAmount,
    nextDeadline,
    daysDelayed,
    monthsOverdue,
  };
};
