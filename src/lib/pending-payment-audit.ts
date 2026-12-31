import dayjs from "dayjs";
import { updateStorageItem } from "@/lib/localforage";
import type { TOtherOrdersOpts, TPaidPendingPaymentList } from "@/components/me/tables/types";

export const PAID_PENDING_PAYMENT_STORAGE_KEY = "paid_pending_payment_audit";

export const recordPaidPendingPayments = async (payments: TOtherOrdersOpts) => {
  const paidAt = dayjs().toISOString();
  const paidPayments = payments
    .filter((payment) => Boolean(payment.mop))
    .map((payment) => ({ ...payment, paidAt }));

  if (paidPayments.length === 0) return;

  await updateStorageItem<TPaidPendingPaymentList>(
    PAID_PENDING_PAYMENT_STORAGE_KEY,
    (current) => {
      const recordedIds = new Set(current.filter((payment) => !payment.settled).map((payment) => payment.id));
      return [...current, ...paidPayments.filter((payment) => !recordedIds.has(payment.id))];
    },
    [],
  );
};

export const removePaidPendingPaymentAudit = async (paymentId: string) => {
  if (!paymentId) return;

  await updateStorageItem<TPaidPendingPaymentList>(
    PAID_PENDING_PAYMENT_STORAGE_KEY,
    (current) => current.filter((payment) => payment.id !== paymentId || payment.settled),
    [],
  );
};

// Closes earlier payments for a record so a new balance on it can be paid and recorded separately.
export const settlePaidPendingPaymentAudit = async (paymentId: string) => {
  if (!paymentId) return;

  await updateStorageItem<TPaidPendingPaymentList>(
    PAID_PENDING_PAYMENT_STORAGE_KEY,
    (current) =>
      current.map((payment) => (payment.id === paymentId ? { ...payment, settled: true } : payment)),
    [],
  );
};
