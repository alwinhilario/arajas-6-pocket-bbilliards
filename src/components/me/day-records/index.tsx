"use client";

import React from "react";
import dayjs from "dayjs";
import { INVENTORY_OPTS } from "@/app/constants";
import { SESSION_CONTEXT } from "@/app/provider";
import storage, { onStorageChange } from "@/lib/localforage";
import {
  deleteExpense,
  deleteOrder,
  deletePlasada,
  deleteRemark,
  saveOrder,
  savePlasada,
} from "@/lib/revenue-records";
import { filterObject, getTotalAmount } from "@/lib/utils";
import Payment from "../payment";
import RecordForm, { type FormTarget } from "../revenue-list/record-form";
import { ConfirmModal } from "../shared/modal";
import { AddButton, EmptyState, RecordList, RecordRow, Section } from "../shared/section";
import type { TInventoryList, TOtherOrdersOptsData } from "../tables/types";
import { describeEntry, describeOrder, getTime, type Entry, type RecordKind } from "./describe";

const SCREENS = {
  order: {
    storageKey: "other_orders",
    title: "Today's Orders",
    add: "Add order",
    empty: "No orders yet today.",
    remove: deleteOrder,
  },
  plasada: {
    storageKey: "plasada_list",
    title: "Today's Plasada",
    add: "Add plasada",
    empty: "No plasada yet today.",
    remove: deletePlasada,
  },
  expense: {
    storageKey: "out_list",
    title: "Today's Expenses",
    add: "Add expense",
    empty: "No expenses yet today.",
    remove: deleteExpense,
  },
  remark: {
    storageKey: "remarks_list",
    title: "Today's Remarks",
    add: "Add remark",
    empty: "No remarks yet today.",
    remove: deleteRemark,
  },
};

type DayRecord = TOtherOrdersOptsData & Entry;

/** Today's orders, plasada, expenses or remarks: the same list, form and buttons for each. */
export default function DayRecordList({ kind }: { kind: RecordKind }) {
  const { storageKey, title, add, empty, remove } = SCREENS[kind];
  const { value } = React.useContext(SESSION_CONTEXT);
  const [records, setRecords] = React.useState<DayRecord[]>([]);
  const [inventory, setInventory] = React.useState<TInventoryList>(INVENTORY_OPTS);
  const [form, setForm] = React.useState<FormTarget | null>(null);
  const [deleting, setDeleting] = React.useState<DayRecord | null>(null);

  React.useEffect(() => {
    const load = async () => {
      setRecords((await storage.getItem<DayRecord[]>(storageKey)) || []);
      setInventory((await storage.getItem<TInventoryList>("inventory_list")) || INVENTORY_OPTS);
    };
    void load();
    return onStorageChange([storageKey, "inventory_list"], () => void load());
  }, [storageKey]);

  const today: DayRecord[] = filterObject({
    object: records.filter((record) => !record?.is_all),
    filter_from: value.date.date_from,
    filter_to: value.date.date_to,
    propertyName: "date",
  });
  const describe = (record: DayRecord) =>
    kind === "order" ? describeOrder(record, inventory) : describeEntry(kind, record);

  const pay = (record: DayRecord, mop: string) =>
    kind === "order" ? saveOrder({ ...record, mop }, record, inventory) : savePlasada({ ...record, mop }, record);

  return (
    <Section
      title={title}
      total={kind === "remark" ? undefined : getTotalAmount(today)}
      action={<AddButton label={add} onClick={() => setForm({ kind, record: null } as FormTarget)} />}
    >
      {today.length > 0 ? (
        <RecordList>
          {today.map((record, index) => (
            <RecordRow
              key={record.id || index}
              when={getTime(record.date)}
              {...describe(record)}
              payment={
                (kind === "order" || kind === "plasada") &&
                record.id && <Payment mop={record.mop || ""} onPayClick={(mop) => void pay(record, mop)} />
              }
              onEdit={record.id ? () => setForm({ kind, record } as FormTarget) : undefined}
              onDelete={record.id ? () => setDeleting(record) : undefined}
            />
          ))}
        </RecordList>
      ) : (
        <EmptyState>{empty}</EmptyState>
      )}

      {form && (
        <RecordForm
          target={form}
          dayStart={dayjs(value.date.date_from)}
          inventory={inventory}
          onClose={() => setForm(null)}
        />
      )}
      {deleting && (
        <ConfirmModal
          title={`Delete ${describe(deleting).title}?`}
          onConfirm={() => remove(deleting.id)}
          onClose={() => setDeleting(null)}
        >
          This cannot be undone.
        </ConfirmModal>
      )}
    </Section>
  );
}
