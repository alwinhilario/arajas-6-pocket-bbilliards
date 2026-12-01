"use client";

import React from "react";
import dayjs from "dayjs";
import { FaEdit, FaEye, FaLock, FaMoneyBillWave, FaPlus, FaTrash } from "react-icons/fa";
import { Badge } from "@/components/ui/badge";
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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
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

const formatMonths = (months: number) => `${months} ${months === 1 ? "month" : "months"}`;
const formatDays = (days: number) => `${days} ${days === 1 ? "day" : "days"}`;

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
  const [paymentMonths, setPaymentMonths] = React.useState("1");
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
    setPaymentMonths("1");
    setPaymentAmount("");
    setPaymentMop("");
    setPaymentRemarks("");
    setPaymentNewDeadline(currentDeadline.add(1, "month").toDate());
  };

  const paymentLocker = lockers.find((item) => item.id === paymentLockerId) || null;
  const detailsLocker = lockers.find((item) => item.id === detailsLockerId) || null;

  const parsedMonths = Number.parseInt(paymentMonths, 10);
  const parsedAmount = Number.parseFloat(paymentAmount);
  const isPaymentValid =
    Boolean(paymentLocker) &&
    Boolean(paymentNewDeadline) &&
    Number.isInteger(parsedMonths) &&
    parsedMonths >= 1 &&
    Number.isFinite(parsedAmount) &&
    parsedAmount > 0 &&
    (paymentMop === "gcash" || paymentMop === "maya" || paymentMop === "cash");

  const confirmPayment = async () => {
    if (!paymentLocker || !isPaymentValid || !paymentMop || !paymentNewDeadline) return;

    const coveredFrom = getLockerCurrentDeadline(paymentLocker);
    const coveredUntil = dayjs(paymentNewDeadline).startOf("day");

    const newPayment: TLockerPayment = {
      id: makeId(),
      months: parsedMonths,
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
    setPaymentMonths("1");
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
    if (!query) return lockers;
    return lockers.filter(
      (item) =>
        item.userName.toLowerCase().includes(query) || item.lockerNo.toLowerCase().includes(query),
    );
  }, [lockers, search]);

  const summary = React.useMemo(() => {
    return lockers.reduce(
      (acc, item) => {
        const billing = getLockerBillingSummary(item);
        acc.totalLockers += 1;
        acc.totalCollected += billing.totalPaidAmount;
        return acc;
      },
      { totalLockers: 0, totalCollected: 0 },
    );
  }, [lockers]);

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
            <DialogTitle>{editingLocker ? "Edit Locker" : "Create Locker"}</DialogTitle>
            <DialogDescription>
              Enter the user name, locker number, and start date. Monthly payment deadlines are calculated
              every month from this date.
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
              <div className='font-semibold'>Date</div>
              <DatePicker
                value={createdDate}
                onChange={setCreatedDate}
                className='h-12 w-full text-sm'
                buttonProps={{ "aria-label": "Locker date" }}
              />
            </div>
            {createdDate && (
              <div className='rounded-md border bg-muted/40 px-3 py-2 text-xs text-muted-foreground'>
                Initial next payment deadline:{" "}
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
              {editingLocker ? "Save Changes" : "Create Locker"}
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
                <DialogTitle>Proceed to Payment</DialogTitle>
                <DialogDescription>
                  {paymentLocker.userName} · Locker #{paymentLocker.lockerNo}
                </DialogDescription>
              </DialogHeader>
              <div className='space-y-3'>
                <div className='flex items-center justify-between rounded-md border bg-muted/40 p-3 text-xs'>
                  <span className='text-muted-foreground'>Current Deadline:</span>
                  <span className='font-semibold'>
                    {currentPaymentDeadline.format("MMM DD, YYYY")}
                  </span>
                </div>

                <label className='block space-y-1'>
                  <span className='font-semibold'>How Many Months</span>
                  <Input
                    type='number'
                    min='1'
                    step='1'
                    placeholder='1'
                    value={paymentMonths}
                    onChange={(event) => {
                      const nextValue = event.target.value;
                      setPaymentMonths(nextValue);
                      const nextMonths = Number.parseInt(nextValue, 10);
                      if (Number.isInteger(nextMonths) && nextMonths >= 1) {
                        setPaymentNewDeadline(currentPaymentDeadline.add(nextMonths, "month").toDate());
                      }
                    }}
                  />
                </label>

                <div className='space-y-1'>
                  <div className='font-semibold'>New Deadline After Payment</div>
                  <DatePicker
                    value={paymentNewDeadline}
                    onChange={setPaymentNewDeadline}
                    className='h-12 w-full text-sm'
                    buttonProps={{ "aria-label": "New deadline after payment" }}
                  />
                </div>

                <label className='block space-y-1'>
                  <span className='font-semibold'>Amount (PHP)</span>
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
                  <div className='font-semibold'>Mode of Payment</div>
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
                  Confirm Payment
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
        <DialogContent className='max-h-[90vh] overflow-y-auto sm:max-w-3xl'>
          {detailsLocker &&
            (() => {
              const billing = getLockerBillingSummary(detailsLocker);
              const history = [...(detailsLocker.payments || [])].reverse();
              return (
                <>
                  <DialogHeader>
                    <DialogTitle className='flex items-center gap-2'>
                      <FaLock className='h-4 w-4 text-gray-700' />
                      {detailsLocker.userName} — Locker #{detailsLocker.lockerNo}
                    </DialogTitle>
                    <DialogDescription>
                      Created {dayjs(detailsLocker.createdDate).format("MMM DD, YYYY")} · Next Deadline:{" "}
                      {billing.nextDeadline.format("MMM DD, YYYY")} ·{" "}
                      {billing.daysDelayed > 0
                        ? `${formatDays(billing.daysDelayed)} delayed`
                        : "On time"}
                    </DialogDescription>
                  </DialogHeader>

                  <div className='grid grid-cols-2 gap-3 sm:grid-cols-4'>
                    <div className='rounded-md border bg-gray-50 p-3'>
                      <div className='text-xs text-muted-foreground'>Paid Months</div>
                      <div className='text-base font-bold'>{formatMonths(billing.paidMonths)}</div>
                    </div>
                    <div className='rounded-md border bg-gray-50 p-3'>
                      <div className='text-xs text-muted-foreground'>Total Paid</div>
                      <div className='text-base font-bold text-green-600'>
                        {convertCurrency(billing.totalPaidAmount, false)}
                      </div>
                    </div>
                    <div className='rounded-md border bg-gray-50 p-3'>
                      <div className='text-xs text-muted-foreground'>Next Deadline</div>
                      <div className='text-base font-bold'>
                        {billing.nextDeadline.format("MMM DD, YYYY")}
                      </div>
                    </div>
                    <div className='rounded-md border bg-gray-50 p-3'>
                      <div className='text-xs text-muted-foreground'>Days Delayed</div>
                      <div
                        className={clsx(
                          "text-base font-bold",
                          billing.daysDelayed > 0 ? "text-red-600" : "text-green-600",
                        )}
                      >
                        {formatDays(billing.daysDelayed)}
                      </div>
                    </div>
                  </div>

                  <div className='space-y-2'>
                    <div className='flex items-center justify-between'>
                      <h3 className='font-semibold'>Payment History</h3>
                      <Button
                        size='sm'
                        onClick={() => {
                          setDetailsLockerId(null);
                          openPaymentModal(detailsLocker);
                        }}
                      >
                        <FaMoneyBillWave className='h-3.5 w-3.5' />
                        Proceed to Payment
                      </Button>
                    </div>

                    {history.length > 0 ? (
                      <div className='rounded-md border'>
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead className='bg-gray-100 font-bold text-gray-600'>Paid On</TableHead>
                              <TableHead className='bg-gray-100 font-bold text-gray-600'>Months</TableHead>
                              <TableHead className='bg-gray-100 font-bold text-gray-600'>
                                Covered Period
                              </TableHead>
                              <TableHead className='bg-gray-100 font-bold text-gray-600'>MOP</TableHead>
                              <TableHead className='bg-gray-100 font-bold text-gray-600 text-right'>
                                Amount
                              </TableHead>
                              <TableHead className='bg-gray-100 font-bold text-gray-600'>Remarks</TableHead>
                              <TableHead className='bg-gray-100 font-bold text-gray-600'></TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {history.map((payment) => (
                              <TableRow key={payment.id}>
                                <TableCell>
                                  {dayjs(payment.paidAt).format("MMM DD, YYYY hh:mm A")}
                                </TableCell>
                                <TableCell>{formatMonths(payment.months)}</TableCell>
                                <TableCell>
                                  {dayjs(payment.coveredFrom).format("MMM DD, YYYY")} →{" "}
                                  {dayjs(payment.coveredUntil).format("MMM DD, YYYY")}
                                </TableCell>
                                <TableCell>
                                  <span
                                    className={clsx(
                                      "inline-flex items-center rounded px-2 py-0.5 text-xs font-bold",
                                      MOP_BADGE_CLASSES[payment.mop],
                                    )}
                                  >
                                    {MOP_LABELS[payment.mop]}
                                  </span>
                                </TableCell>
                                <TableCell className='text-right font-semibold'>
                                  {convertCurrency(Number.parseFloat(payment.amount) || 0, false)}
                                </TableCell>
                                <TableCell className='text-muted-foreground'>
                                  {payment.remarks || "--"}
                                </TableCell>
                                <TableCell className='text-right'>
                                  <Button
                                    size='icon-sm'
                                    variant='destructive'
                                    aria-label='Delete payment record'
                                    onClick={() =>
                                      setPaymentToDelete({ lockerId: detailsLocker.id, payment })
                                    }
                                  >
                                    <FaTrash className='h-3 w-3' />
                                  </Button>
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    ) : (
                      <div className='rounded-lg border border-dashed p-6 text-center text-muted-foreground'>
                        No payments recorded yet for this locker.
                      </div>
                    )}
                  </div>

                  <DialogFooter showCloseButton />
                </>
              );
            })()}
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
              This will permanently remove {lockerToDelete?.userName} (Locker #{lockerToDelete?.lockerNo})
              and its payment history.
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

      {/* Top Bar */}
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <div>
          <h2 className='flex items-center gap-2 text-lg font-bold'>
            <FaLock className='h-4 w-4 text-gray-700' /> Locker
          </h2>
          <p className='text-sm text-muted-foreground'>
            Manage locker rentals, monthly payment deadlines, delays, and payment history.
          </p>
        </div>

        <div className='flex flex-wrap items-center gap-2'>
          <Input
            placeholder='Search name or locker no...'
            className='h-10 w-56 text-sm'
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <Button size='xl' className='cursor-pointer' onClick={() => openCreateForm()}>
            <FaPlus className='h-4 w-4' />
            Add Locker
          </Button>
        </div>
      </div>

      {/* Summary Badges */}
      <div className='flex flex-wrap gap-2 text-xs font-semibold'>
        <span className='rounded-md border bg-gray-50 px-3 py-1.5'>
          Total Lockers: {summary.totalLockers}
        </span>
        <span className='rounded-md border border-green-300 bg-green-50 px-3 py-1.5 text-green-700'>
          Total Collected: {convertCurrency(summary.totalCollected, false)}
        </span>
      </div>

      {/* Main Locker Table */}
      <div className='overflow-x-auto rounded-md border'>
        <Table>
          <TableHeader>
            <TableRow className='px-2 font-bold text-gray-600'>
              <TableHead className='bg-gray-100 px-3 font-bold'>User Name</TableHead>
              <TableHead className='bg-gray-100 px-3 font-bold'>Locker No.</TableHead>
              <TableHead className='bg-gray-100 px-3 font-bold'>Date</TableHead>
              <TableHead className='bg-gray-100 px-3 font-bold'>Deadline of Next Payment</TableHead>
              <TableHead className='bg-gray-100 px-3 font-bold'>How Many Months</TableHead>
              <TableHead className='bg-gray-100 px-3 font-bold'>Days Delayed</TableHead>
              <TableHead className='bg-gray-100 px-3 font-bold text-right'>Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredLockers.map((entry) => {
              const billing = getLockerBillingSummary(entry);
              const isDelayed = billing.daysDelayed > 0;
              const isDueToday = billing.daysDelayed === 0 && billing.nextDeadline.isSame(dayjs(), "day");

              return (
                <TableRow key={entry.id}>
                  <TableCell className='px-3 font-semibold'>{entry.userName}</TableCell>
                  <TableCell className='px-3'>
                    <Badge variant='outline' className='font-mono font-bold'>
                      #{entry.lockerNo}
                    </Badge>
                  </TableCell>
                  <TableCell className='px-3'>
                    {dayjs(entry.createdDate).format("MMM DD, YYYY")}
                  </TableCell>
                  <TableCell className='px-3'>
                    <span
                      className={clsx("font-medium", {
                        "font-bold text-red-600": isDelayed,
                        "font-bold text-amber-600": isDueToday,
                      })}
                    >
                      {billing.nextDeadline.format("MMM DD, YYYY")}
                    </span>
                    {isDueToday && (
                      <Badge variant='outline' className='ml-2 border-amber-400 bg-amber-50 text-amber-700'>
                        Due today
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className='px-3'>
                    <div className='flex flex-wrap items-center gap-1.5'>
                      <span className='font-medium'>{formatMonths(billing.paidMonths)}</span>
                      {billing.monthsOverdue > 0 && (
                        <Badge variant='destructive'>
                          {billing.monthsOverdue} {billing.monthsOverdue === 1 ? "mo" : "mos"} overdue
                        </Badge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className='px-3'>
                    {isDelayed ? (
                      <Badge variant='destructive' className='font-bold'>
                        {formatDays(billing.daysDelayed)}
                      </Badge>
                    ) : (
                      <Badge variant='success'>0 days</Badge>
                    )}
                  </TableCell>
                  <TableCell className='px-3'>
                    <div className='flex flex-wrap items-center justify-end gap-2'>
                      <Button
                        size='sm'
                        className='cursor-pointer'
                        onClick={() => openPaymentModal(entry)}
                      >
                        <FaMoneyBillWave className='h-3.5 w-3.5' />
                        Proceed to Payment
                      </Button>
                      <Button
                        size='sm'
                        variant='outline'
                        className='cursor-pointer'
                        onClick={() => setDetailsLockerId(entry.id)}
                      >
                        <FaEye className='h-3.5 w-3.5' />
                        View Details ({(entry.payments || []).length})
                      </Button>
                      <Button
                        size='sm'
                        variant='outline'
                        className='cursor-pointer'
                        onClick={() => openCreateForm(entry)}
                      >
                        <FaEdit className='h-3.5 w-3.5' />
                        Edit
                      </Button>
                      <Button
                        size='sm'
                        variant='destructive'
                        className='cursor-pointer'
                        onClick={() => setLockerToDelete(entry)}
                      >
                        <FaTrash className='h-3.5 w-3.5' />
                        Delete
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
            {filteredLockers.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className='py-8 text-center text-muted-foreground'>
                  {lockers.length === 0
                    ? "No lockers yet. Click Add Locker to create one."
                    : "No lockers match your search."}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </Card>
  );
}
