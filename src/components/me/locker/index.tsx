"use client";

import React from "react";
import dayjs from "dayjs";
import { FaEdit, FaHistory, FaLock, FaPlus, FaTrash } from "react-icons/fa";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DatePicker } from "@/components/ui/date-picker";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import Payment from "@/components/me/payment";
import type {
  TLockerEntry,
  TLockerList,
  TLockerPayment,
  TLockerPaymentMethod,
} from "@/components/me/tables/types";
import storage, { onStorageChange, updateStorageItem } from "@/lib/localforage";
import {
  getLockerBillingSummary,
  getLockerCurrentDeadline,
  getLockerNextDeadline,
  LOCKER_STORAGE_KEY,
} from "@/lib/locker-utils";
import { convertCurrency } from "@/lib/utils";
import clsx from "clsx";

const makeId = () => `${dayjs().format("YYYYMMDDHHmmssSSS")}-${Math.random().toString(36).slice(2, 8)}`;

const MOP_LABELS: Record<TLockerPaymentMethod, string> = {
  gcash: "GCash",
  maya: "Maya",
  cash: "Cash",
};

const MOP_BADGE_CLASSES: Record<TLockerPaymentMethod, string> = {
  gcash: "bg-[#0479f7] text-white",
  maya: "bg-black text-[#1aec96]",
  cash: "border border-blue-600 bg-white text-blue-600",
};

const formatDays = (days: number) => `${days} ${days === 1 ? "day" : "days"}`;

/** One plain line that says where a locker stands. */
const getLockerStatus = (entry: TLockerEntry) => {
  const { daysDelayed, nextDeadline } = getLockerBillingSummary(entry);
  const deadline = nextDeadline.format("MMM D, YYYY");
  if (daysDelayed > 0)
    return { label: `${formatDays(daysDelayed)} late`, deadline, className: "bg-red-100 text-red-700" };
  if (nextDeadline.isSame(dayjs(), "day"))
    return { label: "Due today", deadline, className: "bg-amber-100 text-amber-800" };
  return { label: "OK", deadline, className: "bg-green-100 text-green-700" };
};

export default function Locker() {
  const [lockers, setLockers] = React.useState<TLockerList>([]);
  const [search, setSearch] = React.useState("");

  // Create / Edit dialog state
  const [formOpen, setFormOpen] = React.useState(false);
  const [editingLocker, setEditingLocker] = React.useState<TLockerEntry | null>(null);
  const [userName, setUserName] = React.useState("");
  const [lockerNo, setLockerNo] = React.useState("");
  const [createdDate, setCreatedDate] = React.useState<Date | undefined>(() => new Date());

  // Proceed to Payment dialog state
  const [paymentLockerId, setPaymentLockerId] = React.useState<string | null>(null);
  const [paymentAmount, setPaymentAmount] = React.useState("");
  const [paymentMop, setPaymentMop] = React.useState<TLockerPaymentMethod | "">("");
  const [paymentRemarks, setPaymentRemarks] = React.useState("");
  const [paymentNewDeadline, setPaymentNewDeadline] = React.useState<Date | undefined>(undefined);

  // View Details (Payment History) dialog state
  const [detailsLockerId, setDetailsLockerId] = React.useState<string | null>(null);

  // Delete confirmations
  const [lockerToDelete, setLockerToDelete] = React.useState<TLockerEntry | null>(null);
  const [paymentToDelete, setPaymentToDelete] = React.useState<{
    lockerId: string;
    payment: TLockerPayment;
  } | null>(null);

  React.useEffect(() => {
    const load = async () => {
      const saved = await storage.getItem<TLockerList>(LOCKER_STORAGE_KEY);
      setLockers(Array.isArray(saved) ? saved : []);
    };
    void load();
    return onStorageChange(LOCKER_STORAGE_KEY, (_key, value) => {
      if (Array.isArray(value)) setLockers(value as TLockerList);
      else void load();
    });
  }, []);

  const saveUpdate = async (update: (current: TLockerList) => TLockerList) => {
    const updated = await updateStorageItem<TLockerList>(LOCKER_STORAGE_KEY, update, []);
    setLockers(updated);
  };

  const openCreateForm = (entry?: TLockerEntry) => {
    setEditingLocker(entry || null);
    setUserName(entry?.userName || "");
    setLockerNo(entry?.lockerNo || "");
    const parsedDate = entry?.createdDate ? dayjs(entry.createdDate) : dayjs();
    setCreatedDate(parsedDate.isValid() ? parsedDate.toDate() : new Date());
    setFormOpen(true);
  };

  const saveLocker = async () => {
    const normalizedName = userName.trim();
    const normalizedLockerNo = lockerNo.trim();
    if (!normalizedName || !normalizedLockerNo || !createdDate) return;

    const normalizedDate = dayjs(createdDate).format("YYYY-MM-DD");

    if (editingLocker) {
      await saveUpdate((current) =>
        current.map((item) =>
          item.id === editingLocker.id
            ? {
                ...item,
                userName: normalizedName,
                lockerNo: normalizedLockerNo,
                createdDate: normalizedDate,
                updatedAt: dayjs().toISOString(),
              }
            : item,
        ),
      );
    } else {
      const newEntry: TLockerEntry = {
        id: makeId(),
        userName: normalizedName,
        lockerNo: normalizedLockerNo,
        createdDate: normalizedDate,
        payments: [],
      };
      await saveUpdate((current) => [...current, newEntry]);
    }

    setFormOpen(false);
    setEditingLocker(null);
    setUserName("");
    setLockerNo("");
    setCreatedDate(new Date());
  };

  const openPaymentModal = (entry: TLockerEntry) => {
    const currentDeadline = getLockerCurrentDeadline(entry);
    setPaymentLockerId(entry.id);
    // Start from what this locker paid last time; it can still be changed.
    setPaymentAmount(entry.payments?.[entry.payments.length - 1]?.amount || "");
    setPaymentMop("");
    setPaymentRemarks("");
    setPaymentNewDeadline(currentDeadline.add(1, "month").toDate());
  };

  const paymentLocker = lockers.find((item) => item.id === paymentLockerId) || null;
  const detailsLocker = lockers.find((item) => item.id === detailsLockerId) || null;

  const parsedAmount = Number.parseFloat(paymentAmount);
  const isPaymentValid =
    Boolean(paymentLocker) &&
    Boolean(paymentNewDeadline) &&
    Number.isFinite(parsedAmount) &&
    parsedAmount > 0 &&
    (paymentMop === "gcash" || paymentMop === "maya" || paymentMop === "cash");

  const confirmPayment = async () => {
    if (!paymentLocker || !isPaymentValid || !paymentMop || !paymentNewDeadline) return;

    const coveredFrom = getLockerCurrentDeadline(paymentLocker);
    const coveredUntil = dayjs(paymentNewDeadline).startOf("day");

    const newPayment: TLockerPayment = {
      id: makeId(),
      months: Math.max(1, Math.round(coveredUntil.diff(coveredFrom, "month", true))),
      amount: String(parsedAmount),
      mop: paymentMop,
      paidAt: dayjs().toISOString(),
      coveredFrom: coveredFrom.format("YYYY-MM-DD"),
      coveredUntil: coveredUntil.format("YYYY-MM-DD"),
      remarks: paymentRemarks.trim() || undefined,
    };

    await saveUpdate((current) =>
      current.map((item) =>
        item.id === paymentLocker.id
          ? {
              ...item,
              payments: [...(item.payments || []), newPayment],
              updatedAt: dayjs().toISOString(),
            }
          : item,
      ),
    );

    setPaymentLockerId(null);
    setPaymentAmount("");
    setPaymentMop("");
    setPaymentRemarks("");
    setPaymentNewDeadline(undefined);
  };

  const confirmDeleteLocker = async () => {
    if (!lockerToDelete) return;
    const targetId = lockerToDelete.id;
    await saveUpdate((current) => current.filter((item) => item.id !== targetId));
    if (detailsLockerId === targetId) setDetailsLockerId(null);
    if (paymentLockerId === targetId) setPaymentLockerId(null);
    setLockerToDelete(null);
  };

  const confirmDeletePayment = async () => {
    if (!paymentToDelete) return;
    const { lockerId, payment } = paymentToDelete;
    await saveUpdate((current) =>
      current.map((item) =>
        item.id === lockerId
          ? {
              ...item,
              payments: (item.payments || []).filter((p) => p.id !== payment.id),
              updatedAt: dayjs().toISOString(),
            }
          : item,
      ),
    );
    setPaymentToDelete(null);
  };

  const filteredLockers = React.useMemo(() => {
    const query = search.trim().toLowerCase();
    return lockers
      .filter(
        (item) =>
          !query || item.userName.toLowerCase().includes(query) || item.lockerNo.toLowerCase().includes(query),
      )
      .sort((a, b) => getLockerCurrentDeadline(a).valueOf() - getLockerCurrentDeadline(b).valueOf());
  }, [lockers, search]);

  const lateCount = lockers.filter((item) => getLockerBillingSummary(item).daysDelayed > 0).length;

  const canSaveForm = userName.trim().length > 0 && lockerNo.trim().length > 0 && Boolean(createdDate);

  const currentPaymentDeadline = React.useMemo(() => {
    if (!paymentLocker) return null;
    return getLockerCurrentDeadline(paymentLocker);
  }, [paymentLocker]);

  return (
    <Card className='space-y-5 p-5'>
      {/* Create / Edit Locker Dialog */}
      <Dialog
        open={formOpen}
        onOpenChange={(open) => {
          setFormOpen(open);
          if (!open) setEditingLocker(null);
        }}
      >
        <DialogContent className='sm:max-w-md'>
          <DialogHeader>
            <DialogTitle>{editingLocker ? "Edit Locker" : "Add Locker"}</DialogTitle>
            <DialogDescription>
              Payment is due every month from the start date.
            </DialogDescription>
          </DialogHeader>
          <div className='space-y-3'>
            <label className='block space-y-1'>
              <span className='font-semibold'>User Name</span>
              <Input
                autoFocus
                placeholder='Enter user name'
                value={userName}
                onChange={(event) => setUserName(event.target.value)}
              />
            </label>
            <label className='block space-y-1'>
              <span className='font-semibold'>Locker No.</span>
              <Input
                placeholder='e.g. 1, L-01, A1'
                value={lockerNo}
                onChange={(event) => setLockerNo(event.target.value)}
              />
            </label>
            <div className='space-y-1'>
              <div className='font-semibold'>Start Date</div>
              <DatePicker
                value={createdDate}
                onChange={setCreatedDate}
                className='h-12 w-full text-sm'
                buttonProps={{ "aria-label": "Locker date" }}
              />
            </div>
            {createdDate && (
              <div className='rounded-md border bg-muted/40 px-3 py-2 text-xs text-muted-foreground'>
                First payment due:{" "}
                <span className='font-semibold text-foreground'>
                  {getLockerNextDeadline(dayjs(createdDate).format("YYYY-MM-DD"), 0).format("MMM DD, YYYY")}
                </span>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant='outline' onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button disabled={!canSaveForm} onClick={() => void saveLocker()}>
              {editingLocker ? "Save" : "Add"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Proceed to Payment Dialog */}
      <Dialog
        open={paymentLocker !== null}
        onOpenChange={(open) => {
          if (!open) setPaymentLockerId(null);
        }}
      >
        <DialogContent className='sm:max-w-md'>
          {paymentLocker && currentPaymentDeadline && (
            <>
              <DialogHeader>
                <DialogTitle>Pay Locker #{paymentLocker.lockerNo}</DialogTitle>
                <DialogDescription>
                  {paymentLocker.userName} · Due {currentPaymentDeadline.format("MMM D, YYYY")}
                </DialogDescription>
              </DialogHeader>
              <div className='space-y-3'>
                <div className='space-y-1'>
                  <div className='font-semibold'>Paid Until</div>
                  <DatePicker
                    value={paymentNewDeadline}
                    onChange={setPaymentNewDeadline}
                    className='h-12 w-full text-sm'
                    buttonProps={{ "aria-label": "Paid until" }}
                  />
                </div>

                <label className='block space-y-1'>
                  <span className='font-semibold'>Amount</span>
                  <Input
                    type='number'
                    min='0'
                    placeholder='Enter amount'
                    value={paymentAmount}
                    onChange={(event) => setPaymentAmount(event.target.value)}
                  />
                </label>

                <label className='block space-y-1'>
                  <span className='font-semibold'>Remarks (optional)</span>
                  <Input
                    placeholder='Remarks...'
                    value={paymentRemarks}
                    onChange={(event) => setPaymentRemarks(event.target.value)}
                  />
                </label>

                <div className='space-y-1'>
                  <div className='font-semibold'>MOP</div>
                  <Payment
                    className='w-full'
                    mop={paymentMop}
                    onPayClick={(type) => setPaymentMop(type as TLockerPaymentMethod | "")}
                  />
                </div>
              </div>
              <DialogFooter>
                <Button variant='outline' onClick={() => setPaymentLockerId(null)}>
                  Cancel
                </Button>
                <Button disabled={!isPaymentValid} onClick={() => void confirmPayment()}>
                  Confirm
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* View Details (Payment History) Dialog */}
      <Dialog
        open={detailsLocker !== null}
        onOpenChange={(open) => {
          if (!open) setDetailsLockerId(null);
        }}
      >
        <DialogContent className='max-h-[90vh] overflow-y-auto sm:max-w-md'>
          {detailsLocker && (
            <>
              <DialogHeader>
                <DialogTitle>
                  #{detailsLocker.lockerNo} · <span className='capitalize'>{detailsLocker.userName}</span>
                </DialogTitle>
                <DialogDescription>Due {getLockerStatus(detailsLocker).deadline}</DialogDescription>
              </DialogHeader>

              {(detailsLocker.payments || []).length > 0 ? (
                <ul className='max-h-[50vh] divide-y overflow-y-auto rounded border'>
                  {[...detailsLocker.payments].reverse().map((payment) => (
                    <li key={payment.id} className='flex items-center gap-3 px-3 py-2'>
                      <div className='min-w-0 flex-1'>
                        <div className='font-semibold'>{dayjs(payment.paidAt).format("MMM D, YYYY")}</div>
                        <div className='text-xs text-muted-foreground'>
                          Paid until {dayjs(payment.coveredUntil).format("MMM D, YYYY")}
                          {payment.remarks && ` · ${payment.remarks}`}
                        </div>
                      </div>
                      <span
                        className={clsx("rounded px-2 py-0.5 text-xs font-bold", MOP_BADGE_CLASSES[payment.mop])}
                      >
                        {MOP_LABELS[payment.mop]}
                      </span>
                      <span className='font-semibold'>
                        {convertCurrency(Number.parseFloat(payment.amount) || 0, false)}
                      </span>
                      <Button
                        size='xl'
                        variant='ghost'
                        className='w-11 text-red-600'
                        aria-label='Delete payment record'
                        onClick={() => setPaymentToDelete({ lockerId: detailsLocker.id, payment })}
                      >
                        <FaTrash />
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className='rounded border border-dashed p-6 text-center text-muted-foreground'>
                  No payments yet.
                </div>
              )}

              <div className='flex gap-2'>
                <Button
                  size='xl'
                  variant='outline'
                  className='flex-1'
                  onClick={() => {
                    setDetailsLockerId(null);
                    openCreateForm(detailsLocker);
                  }}
                >
                  <FaEdit /> Edit
                </Button>
                <Button
                  size='xl'
                  variant='destructive'
                  className='flex-1'
                  onClick={() => setLockerToDelete(detailsLocker)}
                >
                  <FaTrash /> Delete Locker
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Delete Locker Confirmation */}
      <Dialog
        open={lockerToDelete !== null}
        onOpenChange={(open) => {
          if (!open) setLockerToDelete(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete locker?</DialogTitle>
            <DialogDescription>
              This will permanently remove {lockerToDelete?.userName} (Locker #{lockerToDelete?.lockerNo}) and
              its payment history.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant='outline' onClick={() => setLockerToDelete(null)}>
              Cancel
            </Button>
            <Button variant='destructive' onClick={() => void confirmDeleteLocker()}>
              Delete Locker
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Payment Confirmation */}
      <Dialog
        open={paymentToDelete !== null}
        onOpenChange={(open) => {
          if (!open) setPaymentToDelete(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove payment record?</DialogTitle>
            <DialogDescription>
              Removing this payment will recalculate the locker&apos;s next payment deadline and days delayed.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant='outline' onClick={() => setPaymentToDelete(null)}>
              Cancel
            </Button>
            <Button variant='destructive' onClick={() => void confirmDeletePayment()}>
              Remove Payment
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <div className='flex flex-wrap items-center justify-between gap-3'>
        <div>
          <h2 className='flex items-center gap-2 text-lg font-bold'>
            <FaLock className='h-4 w-4 text-gray-700' /> Locker
          </h2>
          <p className='text-sm text-muted-foreground'>
            {lockers.length} {lockers.length === 1 ? "locker" : "lockers"}
            {lateCount > 0 && <span className='font-semibold text-red-600'> · {lateCount} late</span>}
          </p>
        </div>

        <div className='flex items-center gap-2'>
          <Input
            placeholder='Search'
            aria-label='Search name or locker number'
            className='w-48'
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <Button size='xl' className='h-12 cursor-pointer' onClick={() => openCreateForm()}>
            <FaPlus /> Add
          </Button>
        </div>
      </div>

      {filteredLockers.length > 0 ? (
        <ul className='divide-y rounded border'>
          {filteredLockers.map((entry) => {
            const status = getLockerStatus(entry);
            return (
              <li key={entry.id} className='flex items-center gap-3 px-3 py-2'>
                <span className='min-w-12 rounded border bg-gray-50 px-2 py-1.5 text-center font-bold'>
                  #{entry.lockerNo.replace(/^#/, "")}
                </span>
                <div className='min-w-0 flex-1'>
                  <div className='truncate text-base font-semibold capitalize'>{entry.userName}</div>
                  <div className='text-sm text-muted-foreground'>Due {status.deadline}</div>
                </div>
                <span className={clsx("rounded px-2 py-1 text-sm font-semibold", status.className)}>
                  {status.label}
                </span>
                <Button size='xl' className='cursor-pointer px-5' onClick={() => openPaymentModal(entry)}>
                  Pay
                </Button>
                <Button
                  size='xl'
                  variant='outline'
                  className='w-11 cursor-pointer'
                  aria-label={`History and options for ${entry.userName}`}
                  onClick={() => setDetailsLockerId(entry.id)}
                >
                  <FaHistory />
                </Button>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className='rounded border border-dashed py-8 text-center text-muted-foreground'>
          {lockers.length === 0 ? "No lockers yet. Tap Add to create one." : "No lockers match your search."}
        </div>
      )}
    </Card>
  );
}
