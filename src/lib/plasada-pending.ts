import dayjs from "dayjs";
import isSameOrAfter from "dayjs/plugin/isSameOrAfter";
import type { TOtherOrdersOpts, TOtherOrdersOptsData, TOutList, TPaidPendingPaymentList } from "@/components/me/tables/types";
import storage, { updateStorageItem } from "@/lib/localforage";
import { PAID_PENDING_PAYMENT_STORAGE_KEY, removePaidPendingPaymentAudit } from "@/lib/pending-payment-audit";

dayjs.extend(isSameOrAfter);

const PLASADA_MOP_ADDED_CUTOFF = "2026-12-04";

export const computePlasadaAmount = (paradaValue: string) => {
  const trimmed = paradaValue.trim();
  if (!trimmed) return "";
  const parsed = Number.parseFloat(trimmed);
  if (!Number.isFinite(parsed) || parsed <= 0) return "";
  return String(Math.round(parsed * 0.09090909090909 * 100) / 100);
};

let pendingPlasadaSync: Promise<void> = Promise.resolve();

export const isPlasadaUnpaid = (item: TOutList[number] | null | undefined): boolean => {
  if (!item || typeof item !== "object" || !item.id) return false;
  if (!item.date) return false;

  const itemDate = dayjs(item.date);
  if (!itemDate.isValid()) return false;

  const parsedAmount = Number.parseFloat(item.amount || "0");
  if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) return false;

  if (typeof item.mop === "string") {
    return item.mop.trim().length === 0;
  }

  return itemDate.isSameOrAfter(PLASADA_MOP_ADDED_CUTOFF, "day");
};

export const toPendingPlasadaOrder = (item: TOutList[number]): TOtherOrdersOptsData => ({
  id: item.id || "",
  name: "Plasada",
  item: item.label ? `Parada: ${item.label}` : "Plasada",
  quantity: item.label || "",
  amount: item.amount,
  date: item.date,
  remarks: item.remarks || "",
  mop: "",
  is_plasada: true,
  parada: item.label || "",
});

export const syncUnpaidPlasadaToPending = async (): Promise<void> => {
  const runSync = pendingPlasadaSync
    .catch(() => undefined)
    .then(async () => {
      const [storedPlasada, storedPending, storedAudit] = await Promise.all([
        storage.getItem<unknown>("plasada_list"),
        storage.getItem<unknown>("pending_payment"),
        storage.getItem<unknown>(PAID_PENDING_PAYMENT_STORAGE_KEY),
      ]);

      const plasadaList = Array.isArray(storedPlasada) ? (storedPlasada as TOutList) : [];
      const pendingList = Array.isArray(storedPending) ? (storedPending as TOtherOrdersOpts) : [];
      const auditList = Array.isArray(storedAudit) ? (storedAudit as TPaidPendingPaymentList) : [];

      const existingIds = new Set(pendingList.map((entry) => entry?.id).filter(Boolean));
      const paidAuditIds = new Set(auditList.map((entry) => entry?.id).filter(Boolean));
      const unpaidById = new Map<string, TOtherOrdersOptsData>();

      for (const item of plasadaList) {
        if (isPlasadaUnpaid(item) && item.id) {
          unpaidById.set(item.id, toPendingPlasadaOrder(item));
        }
      }

      const toAdd = Array.from(unpaidById.values()).filter(
        (entry) => !existingIds.has(entry.id) && !paidAuditIds.has(entry.id),
      );

      const hasPendingUpdates = pendingList.some((entry) => {
        if (!entry?.is_plasada || (entry.mop && entry.mop.length > 0)) return false;
        const latest = unpaidById.get(entry.id);
        if (!latest) return false;
        return (
          entry.amount !== latest.amount ||
          entry.remarks !== latest.remarks ||
          entry.parada !== latest.parada ||
          entry.item !== latest.item
        );
      });

      if (toAdd.length === 0 && !hasPendingUpdates) return;

      await updateStorageItem<TOtherOrdersOpts>(
        "pending_payment",
        (current) => {
          const currentList = Array.isArray(current) ? current : [];
          const syncedList = currentList.map((entry) => {
            if (!entry?.is_plasada || (entry.mop && entry.mop.length > 0)) return entry;
            const latest = unpaidById.get(entry.id);
            return latest ? { ...entry, ...latest } : entry;
          });
          const currentIds = new Set(syncedList.map((entry) => entry?.id).filter(Boolean));
          const uniqueAdditions = toAdd.filter((entry) => !currentIds.has(entry.id));
          return uniqueAdditions.length > 0 ? [...syncedList, ...uniqueAdditions] : syncedList;
        },
        [],
      );
    });

  pendingPlasadaSync = runSync;
  return runSync;
};

export const removePlasadaFromPending = async (plasadaId: string): Promise<void> => {
  if (!plasadaId) return;

  await removePaidPendingPaymentAudit(plasadaId);
  await updateStorageItem<TOtherOrdersOpts>(
    "pending_payment",
    (current) => (Array.isArray(current) ? current : []).filter((entry) => entry?.id !== plasadaId),
    [],
  );
};

export const syncPlasadaItemChange = async (item: TOutList[number]): Promise<void> => {
  if (!item?.id) return;

  if (item.mop && item.mop.trim().length > 0) {
    await removePlasadaFromPending(item.id);
    return;
  }

  if (!isPlasadaUnpaid(item)) {
    await removePlasadaFromPending(item.id);
    return;
  }

  await removePaidPendingPaymentAudit(item.id);
  const nextPending = toPendingPlasadaOrder(item);

  await updateStorageItem<TOtherOrdersOpts>(
    "pending_payment",
    (current) => {
      const currentList = Array.isArray(current) ? current : [];
      const exists = currentList.some((entry) => entry?.id === item.id);
      if (exists) {
        return currentList.map((entry) => (entry?.id === item.id ? { ...entry, ...nextPending } : entry));
      }
      return [...currentList, nextPending];
    },
    [],
  );
};

export const updatePlasadaPaymentMethod = async (plasadaId: string, mop: string): Promise<void> => {
  if (!plasadaId) return;

  const storedPlasada = await storage.getItem<unknown>("plasada_list");
  if (!Array.isArray(storedPlasada)) return;

  const hasMatch = storedPlasada.some((entry) => entry?.id === plasadaId && entry?.mop !== mop);
  if (!hasMatch) return;

  await updateStorageItem<TOutList>(
    "plasada_list",
    (current) =>
      (Array.isArray(current) ? current : []).map((entry) =>
        entry?.id === plasadaId ? { ...entry, mop } : entry,
      ),
    [],
  );
};
