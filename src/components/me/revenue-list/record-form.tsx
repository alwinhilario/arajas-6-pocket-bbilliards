import React from "react";
import dayjs from "dayjs";
import { INVENTORY_OPTS, NAME_OPTS, TABLE_OPTS } from "@/app/constants";
import { DAILY_RESET_HOUR } from "@/app/provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputSelect } from "@/components/ui/input-select";
import { QuantityStepper } from "@/components/ui/quantity-stepper";
import { Textarea } from "@/components/ui/textarea";
import storage, { updateStorageItem } from "@/lib/localforage";
import { getLockerCurrentDeadline, LOCKER_STORAGE_KEY, type TLockerPaymentRecord } from "@/lib/locker-utils";
import {
  calculateTableRate,
  getAvailableMembershipRewards,
  getReservedMembershipRewards,
  MEMBERSHIP_USERS_STORAGE_KEY,
  normalizeMembershipUser,
  type MembershipReward,
} from "@/lib/membership-rewards";
import { computePlasadaAmount } from "@/lib/plasada-pending";
import {
  addFinishedTable,
  addLockerPayment,
  editLockerPayment,
  saveExpense,
  saveOrder,
  savePlasada,
  saveRemark,
} from "@/lib/revenue-records";
import { convertCurrency, parseAmount } from "@/lib/utils";
import { capitalizeFirstLetter, computeAmountForQuantity, computeOrderAmount } from "../other-orders/order-utils";
import Payment from "../payment";
import { Field, FormButtons, FormError, Modal } from "../shared/modal";
import { combineOutTime, getTableDuration } from "../tables/time-utils";
import type {
  TInventoryList,
  TLockerList,
  TLockerPaymentMethod,
  TMembershipUserList,
  TOptions,
  TOtherOrdersOptsData,
  TOutList,
  TTableOpts,
  TTableOptsData,
} from "../tables/types";

type Entry = TOutList[number];

export type FormTarget =
  | { kind: "order"; record: TOtherOrdersOptsData | null; unpaid?: boolean }
  /** `month` ("YYYY-MM") asks for the date, to add an expense to that month. */
  | { kind: "expense"; record: Entry | null; isOverall?: boolean; month?: string }
  | { kind: "remark" | "plasada"; record: Entry | null }
  | { kind: "locker"; record: TLockerPaymentRecord | null }
  | { kind: "table"; record: null };

const TITLES = {
  order: "Order",
  expense: "Expense",
  remark: "Remark",
  plasada: "Plasada",
  locker: "Locker Payment",
  table: "Table",
};

const RECORD_DATE = "YYYY/MM/DD hh:mm A";
const TABLE_DATE = "YYYY/MM/DD HH:mm:ss";

/** A day runs from 11 AM to 11 AM, so an early hour belongs to the next calendar date. */
const toDayTime = (dayStart: dayjs.Dayjs, time: string) => {
  const [hour, minute] = time.split(":").map(Number);
  const date = dayStart.startOf("day").hour(hour).minute(minute);
  return hour < DAILY_RESET_HOUR ? date.add(1, "day") : date;
};

const getDefaultTime = (dayStart: dayjs.Dayjs) => {
  const now = dayjs();
  return !now.isBefore(dayStart) && now.isBefore(dayStart.add(1, "day")) ? now.format("HH:mm") : "12:00";
};

/** Today for the current month, or the last day of another month. */
const getDefaultDay = (month: string) => {
  const today = dayjs();
  return today.format("YYYY-MM") === month ? today.format("YYYY-MM-DD") : dayjs(`${month}-01`).endOf("month").format("YYYY-MM-DD");
};

/** Adds or edits one record of the opened day. */
export default function RecordForm({
  target,
  dayStart,
  inventory,
  onClose,
}: {
  target: FormTarget;
  dayStart: dayjs.Dayjs;
  inventory: TInventoryList;
  onClose: () => void;
}) {
  const { kind, record } = target;
  const isOverall = target.kind === "expense" && Boolean(target.isOverall);
  const month = target.kind === "expense" && !target.record ? target.month : undefined;
  const isUnpaid = target.kind === "order" && Boolean(target.unpaid);
  const values = (record || {}) as Partial<TOtherOrdersOptsData & Entry>;
  const originalTime = values.date ? dayjs(values.date).format("HH:mm") : "";

  const [form, setForm] = React.useState(() => ({
    name: values.name || "",
    item: values.item || "",
    quantity: values.quantity || "1",
    label: values.label || "",
    amount: String(values.amount ?? ""),
    mop: values.mop || "",
    remarks: values.remarks || "",
    time: originalTime || getDefaultTime(dayStart),
    timeOut: "",
    day: month ? getDefaultDay(month) : "",
    table: "",
    memberId: "",
    rewards: [] as MembershipReward[],
    lockerId: "",
    months: "1",
  }));
  const [names, setNames] = React.useState<TOptions>([]);
  const [lockers, setLockers] = React.useState<TLockerList>([]);
  const [members, setMembers] = React.useState<TMembershipUserList>([]);
  const [activeTables, setActiveTables] = React.useState<TTableOpts>([]);
  const [error, setError] = React.useState("");
  const [isSaving, setIsSaving] = React.useState(false);

  React.useEffect(() => {
    const load = async () => {
      setNames((await storage.getItem<TOptions>("name_list")) || (NAME_OPTS as TOptions));
      setLockers((await storage.getItem<TLockerList>(LOCKER_STORAGE_KEY)) || []);
      const users = (await storage.getItem<TMembershipUserList>(MEMBERSHIP_USERS_STORAGE_KEY)) || [];
      setMembers(users.map(normalizeMembershipUser));
      setActiveTables((await storage.getItem<TTableOpts>("tables")) || []);
    };
    void load();
  }, []);

  const change = (changes: Partial<typeof form>) => setForm((previous) => ({ ...previous, ...changes }));

  const nameOptions = names.map(({ label, value }) => ({ label, value }));
  if (form.name && !nameOptions.some((option) => option.value === form.name)) {
    nameOptions.unshift({ label: form.name, value: form.name });
  }
  const itemOptions = inventory.map(({ label, value }) => ({ label, value }));
  if (form.item && !itemOptions.some((option) => option.value === form.item)) {
    itemOptions.unshift({ label: form.item, value: form.item });
  }

  const tableIn = kind === "table" && form.time ? toDayTime(dayStart, form.time).format(TABLE_DATE) : "";
  const tableOut = tableIn && form.timeOut ? combineOutTime(tableIn, form.timeOut) : "";
  const member = members.find((user) => user.id === form.memberId);
  const available = member && getAvailableMembershipRewards(member, getReservedMembershipRewards(member.id, activeTables));
  const rewardOptions: { value: MembershipReward; label: string; left: number }[] = [
    { value: "discount", label: "Discount ₱50", left: available?.discounts ?? 0 },
    { value: "free_hour", label: "Free 1 hour", left: available?.freeHours ?? 0 },
  ];
  const tableRate = tableOut
    ? calculateTableRate({
        inValue: tableIn,
        outValue: tableOut,
        membershipUserId: member?.id,
        membershipUserName: member?.name,
        rewards: form.rewards,
      })
    : 0;
  const locker = lockers.find((item) => item.id === form.lockerId);
  const paidUntil = locker && getLockerCurrentDeadline(locker).add(Number(form.months), "month");

  const getProblem = () => {
    if (!form.time) return "Enter the time.";
    if (month && !form.day.startsWith(`${month}-`)) return `Pick a date in ${dayjs(`${month}-01`).format("MMMM YYYY")}.`;
    if (kind === "remark") return form.label.trim() || form.remarks.trim() ? "" : "Enter a label or remarks.";
    if (kind === "table") {
      if (!form.table) return "Select a table.";
      if (!form.timeOut) return "Enter the time out.";
      return getTableDuration(tableIn, tableOut).totalMinutes > 0 ? "" : "Time out must be later than time in.";
    }
    if (kind === "locker" && !record && !locker) return "Select a locker.";
    if (parseAmount(form.amount) <= 0) return "Enter an amount greater than 0.";
    if (kind === "locker" && !form.mop) return "Select a mode of payment.";
    return "";
  };

  const save = async () => {
    const now = dayjs();
    const date = month
      ? dayjs(`${form.day} ${form.day === now.format("YYYY-MM-DD") ? now.format("HH:mm") : "12:00"}`)
      : toDayTime(dayStart, form.time);
    // An unchanged time keeps the exact original date.
    const recordDate = values.date && form.time === originalTime ? values.date : date.format(RECORD_DATE);
    const id = values.id || dayjs().format("YYYY/MM/DD HH:mm:ss.SSS");

    if (target.kind === "order") {
      const { name, item, quantity, amount, mop, remarks } = form;
      await saveOrder(
        { ...target.record, id, name, item, quantity, amount, mop, remarks, date: recordDate },
        target.record,
        inventory,
      );
    } else if (target.kind === "locker") {
      const payment = {
        amount: String(parseAmount(form.amount)),
        mop: form.mop as TLockerPaymentMethod,
        remarks: form.remarks.trim() || undefined,
        paidAt: values.date && form.time === originalTime ? values.date : date.toISOString(),
      };
      if (target.record) {
        await editLockerPayment(target.record.lockerId, target.record.id, payment);
      } else if (locker && paidUntil) {
        await addLockerPayment(locker.id, {
          ...payment,
          id,
          months: Number(form.months),
          coveredFrom: getLockerCurrentDeadline(locker).format("YYYY-MM-DD"),
          coveredUntil: paidUntil.format("YYYY-MM-DD"),
        });
      }
    } else if (target.kind === "table") {
      const { hours, minutes } = getTableDuration(tableIn, tableOut);
      const parts = [
        hours > 0 && `${hours} hour${hours === 1 ? "" : "s"}`,
        minutes > 0 && `${minutes} minute${minutes === 1 ? "" : "s"}`,
      ].filter(Boolean);
      await addFinishedTable({
        ...TABLE_OPTS.find((option) => option.value === form.table),
        id,
        in: tableIn,
        out: tableOut,
        hours: parts.join(" and "),
        diff: { hours, minutes },
        table_rates: String(tableRate),
        amount: String(tableRate),
        membership_user_id: member?.id || "",
        membership_user_name: member?.name || "",
        membership_rewards: form.rewards,
        membership_reward: form.rewards[0],
        mop: [{ label: form.mop, amount: form.mop ? String(tableRate) : "", remarks: "" }],
        remarks: form.remarks,
        status: "Timed out",
        timed_out_at: dayjs(tableOut).format("MMM DD, YYYY - hh:mm A"),
      } as TTableOptsData);
    } else {
      const base = { ...target.record, id, label: form.label, remarks: form.remarks, date: recordDate };
      if (target.kind === "remark") await saveRemark(base as Entry);
      else if (target.kind === "expense") {
        await saveExpense({ ...base, amount: form.amount, ...(isOverall ? { is_all: true } : {}) }, !target.record);
      }
      else {
        // Old plasada has no payment field and counts as paid; an empty one would turn it into a pending payment.
        const isOldRecord = target.record && target.record.mop === undefined && !form.mop;
        await savePlasada(
          { ...base, amount: form.amount, ...(isOldRecord ? {} : { mop: form.mop }) },
          target.record,
        );
      }
    }
  };

  const submit = async () => {
    const problem = getProblem();
    setError(problem);
    if (problem) return;

    setIsSaving(true);
    try {
      await save();
      onClose();
    } catch (saveError) {
      console.error("Unable to save the record.", saveError);
      setError("Unable to save. Please try again.");
      setIsSaving(false);
    }
  };

  const title = `${record ? "Edit" : "Add"} ${isUnpaid ? "Pending Payment" : isOverall ? "Overall Expense" : TITLES[kind]}`;
  const hasMop = !isUnpaid && kind !== "expense" && kind !== "remark";

  const addName = async (text: string) => {
    const label = capitalizeFirstLetter(text);
    const id = dayjs().format("YYYY/MM/DD HH:mm:ss.SSSS");
    setNames(
      await updateStorageItem<TOptions>("name_list", (current) => [...current, { id, label, value: label }], NAME_OPTS),
    );
  };

  const addProduct = (text: string) => {
    const id = dayjs().format("YYYY/MM/DD HH:mm:ss.SSSS");
    const product = { id, value: id, label: capitalizeFirstLetter(text), amount: "", total_stock: "", remaining: "", remarks: "" };
    return updateStorageItem<TInventoryList>("inventory_list", (current) => [...current, product], INVENTORY_OPTS);
  };

  return (
    <Modal
      size='sm'
      title={title}
      description={`For ${month ? dayjs(`${month}-01`).format("MMMM YYYY") : dayStart.format("ddd, MMM D, YYYY")}`}
      closeOnBackdrop={false}
      onClose={onClose}
      footer={<FormButtons isSaving={isSaving} onClose={onClose} onSave={() => void submit()} />}
    >
      <div className='space-y-3'>
          {kind === "order" && (
            <>
              <Field label='Name'>
                <InputSelect
                  placeholder='Name'
                  className='capitalize'
                  value={form.name}
                  options={nameOptions}
                  onAddClick={(text) => void addName(text)}
                  onValueChange={(name) => change({ name })}
                />
              </Field>
              <Field label='Item'>
                <InputSelect
                  value={form.item}
                  options={itemOptions}
                  onAddClick={(text) => void addProduct(text)}
                  onValueChange={(item) =>
                    change({ item, amount: computeOrderAmount(inventory, item, form.quantity, form.amount) })
                  }
                />
              </Field>
            </>
          )}

          {month && (
            <Field label='Date'>
              <Input
                aria-label='Date'
                type='date'
                min={`${month}-01`}
                max={dayjs(`${month}-01`).endOf("month").format("YYYY-MM-DD")}
                value={form.day}
                onChange={(event) => change({ day: event.target.value })}
              />
            </Field>
          )}
          {(kind === "expense" || kind === "remark") && (
            <Field label={kind === "expense" ? "Description" : "Label"}>
              <Input
                aria-label='Label'
                value={form.label}
                onChange={(event) => change({ label: event.target.value })}
              />
            </Field>
          )}

          {kind === "plasada" && (
            <Field label='Parada'>
              <Input
                aria-label='Parada'
                type='number'
                value={form.label}
                onChange={(event) =>
                  change({ label: event.target.value, amount: computePlasadaAmount(event.target.value) })
                }
              />
            </Field>
          )}

          {kind === "locker" && !record && (
            <>
              <Field label='Locker'>
                <InputSelect
                  placeholder='Select a locker'
                  emptyMessage='No locker found.'
                  value={form.lockerId}
                  options={lockers.map((item) => ({
                    value: item.id,
                    label: `#${item.lockerNo.replace(/^#/, "")} ${item.userName}`,
                  }))}
                  allowCreate={false}
                  onValueChange={(lockerId) => {
                    const payments = lockers.find((item) => item.id === lockerId)?.payments || [];
                    change({ lockerId, amount: payments[payments.length - 1]?.amount || form.amount });
                  }}
                />
              </Field>
              <Field label='Months'>
                <div className='flex items-center gap-3'>
                  <QuantityStepper value={form.months} onChange={(months) => change({ months })} />
                  {paidUntil && <span>Paid until {paidUntil.format("MMM D, YYYY")}</span>}
                </div>
              </Field>
            </>
          )}

          {kind === "table" && (
            <Field label='Table'>
              <InputSelect
                placeholder='Select a table'
                value={form.table}
                options={TABLE_OPTS.map(({ label, value }) => ({ label, value }))}
                allowCreate={false}
                onValueChange={(table) => change({ table })}
              />
            </Field>
          )}

          {/* Only a table needs its times typed in. Other records save the time by themselves. */}
          {kind === "table" && (
            <div className='grid grid-cols-2 gap-3'>
              <Field label='Time In'>
                <Input
                  aria-label='Time In'
                  type='time'
                  value={form.time}
                  onChange={(event) => change({ time: event.target.value })}
                />
              </Field>
              <Field label='Time Out'>
                <Input
                  aria-label='Time Out'
                  type='time'
                  value={form.timeOut}
                  onChange={(event) => change({ timeOut: event.target.value })}
                />
              </Field>
            </div>
          )}
          {kind !== "table" && kind !== "remark" && (
            <div className='flex gap-3'>
              {kind === "order" && (
                <Field label='Quantity'>
                  <QuantityStepper
                    value={form.quantity}
                    onChange={(quantity) =>
                      setForm((previous) => ({
                        ...previous,
                        quantity,
                        amount: computeAmountForQuantity(
                          inventory,
                          previous.item,
                          previous.quantity,
                          quantity,
                          previous.amount,
                        ),
                      }))
                    }
                  />
                </Field>
              )}
              <div className='min-w-0 flex-1'>
                <Field label='Amount'>
                  <Input
                    aria-label='Amount'
                    type='number'
                    value={form.amount}
                    onChange={(event) => change({ amount: event.target.value })}
                  />
                </Field>
              </div>
            </div>
          )}

          {kind === "table" && (
            <Field label='Membership'>
              <InputSelect
                placeholder='No member'
                emptyMessage='No member found.'
                value={form.memberId}
                options={members.map((user) => ({
                  value: user.id,
                  label: `${user.name} · ${user.stamps} ${user.stamps === 1 ? "stamp" : "stamps"}`,
                }))}
                allowCreate={false}
                clearOnReselect
                onValueChange={(memberId) => change({ memberId, rewards: [] })}
              />
              {member && (
                <div className='flex flex-wrap gap-2 pt-1'>
                  {rewardOptions.map(({ value, label, left }) => {
                    const isUsed = form.rewards.includes(value);
                    return (
                      <Button
                        key={value}
                        size='xl'
                        className='cursor-pointer'
                        variant={isUsed ? "default" : "outline"}
                        aria-pressed={isUsed}
                        disabled={!isUsed && left <= 0}
                        onClick={() =>
                          change({
                            rewards: isUsed
                              ? form.rewards.filter((reward) => reward !== value)
                              : [...form.rewards, value],
                          })
                        }
                      >
                        {label} ({left} left)
                      </Button>
                    );
                  })}
                </div>
              )}
            </Field>
          )}

          {kind === "table" && (
            <div className='flex justify-between font-semibold'>
              <span>Table Rate</span>
              <span>{convertCurrency(tableRate)}</span>
            </div>
          )}

          <Field label={kind === "plasada" ? "Versus" : "Remarks"}>
            <Textarea
              aria-label={kind === "plasada" ? "Versus" : "Remarks"}
              value={form.remarks}
              onChange={(event) => change({ remarks: event.target.value })}
            />
          </Field>

          {hasMop && (
            <Field label='Payment'>
              <Payment mop={form.mop} onPayClick={(mop) => change({ mop })} />
              {!form.mop && kind !== "locker" && (
                <div className='pt-1 text-sm text-muted-foreground'>Unpaid goes to Pending Payment.</div>
              )}
            </Field>
          )}
          {isUnpaid && (
            <div className='text-sm text-muted-foreground'>This is saved as an unpaid order for this day.</div>
          )}

          <FormError>{error}</FormError>
      </div>
    </Modal>
  );
}
