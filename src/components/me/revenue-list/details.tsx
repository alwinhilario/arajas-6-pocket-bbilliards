import React from "react";
import type dayjs from "dayjs";
import { INVENTORY_OPTS } from "@/app/constants";
import { Button } from "@/components/ui/button";
import storage, { onStorageChange } from "@/lib/localforage";
import type { TLockerPaymentRecord } from "@/lib/locker-utils";
import {
  deleteExpense,
  deleteLockerPayment,
  deleteOrder,
  deletePending,
  deletePlasada,
  deleteRemark,
  deleteTable,
  getTableRecord,
  saveTable,
} from "@/lib/revenue-records";
import { getTotalAmount, parseAmount } from "@/lib/utils";
import { describeEntry, describeOrder, getItemLabel, getTime } from "../day-records/describe";
import { DailyBreakdown } from "../shared/daily-totals";
import { ConfirmModal } from "../shared/modal";
import { AddButton, EmptyState, joinDetails, peso, RecordList, RecordRow, Section } from "../shared/section";
import { describeTable } from "../tables/table-summary";
import EditPending from "../not-paid-list/edit-pending";
import TableEdit from "../tables/table-edit";
import type {
  TInventoryList,
  TOtherOrdersOpts,
  TOtherOrdersOptsData,
  TOutList,
  TTableOpts,
  TTableOptsData,
} from "../tables/types";
import RecordForm, { type FormTarget } from "./record-form";

export interface DayRecords {
  orders: TOtherOrdersOpts;
  expenses: TOutList;
  remarks: TOutList;
  plasada: TOutList;
  tableHistory: TTableOpts;
  pendingPayment: TOtherOrdersOpts;
  lockerPayments: TLockerPaymentRecord[];
}

type Deletion = { name: string; amount?: string; note?: string; run: () => Promise<unknown> };

function DaySection<T extends { id?: string }>({
  title,
  total,
  rows,
  describe,
  onAdd,
  onEdit,
  onDelete,
}: {
  title: string;
  total?: number;
  rows: T[];
  describe: (row: T) => { when?: string; title: string; detail?: string; amount?: number };
  onAdd: () => void;
  onEdit: (row: T) => void;
  onDelete: (row: T) => void;
}) {
  return (
    <Section
      title={title}
      total={total}
      action={<AddButton label='Add' aria-label={`Add to ${title}`} onClick={onAdd} />}
    >
      {rows.length > 0 ? (
        <RecordList>
          {rows.map((row, index) => (
            <RecordRow
              key={row.id || index}
              {...describe(row)}
              onEdit={row.id ? () => onEdit(row) : undefined}
              onDelete={row.id ? () => onDelete(row) : undefined}
            />
          ))}
        </RecordList>
      ) : (
        <EmptyState>None on this day.</EmptyState>
      )}
    </Section>
  );
}

const SECTIONS: { title: string; key: keyof DayRecords }[] = [
  { title: "Tables", key: "tableHistory" },
  { title: "Orders", key: "orders" },
  { title: "Expenses", key: "expenses" },
  { title: "Remarks", key: "remarks" },
  { title: "Plasada", key: "plasada" },
  { title: "Locker Payments", key: "lockerPayments" },
  { title: "Not Yet Paid", key: "pendingPayment" },
];

const METHOD_NAMES: Record<string, string> = { gcash: "Gcash", maya: "Maya", cash: "Cash" };
const getMethod = (mop?: string) => (mop ? METHOD_NAMES[mop.toLowerCase()] || mop : "");

export default function DailyReport({ data, dayStart }: { data: DayRecords; dayStart: dayjs.Dayjs }) {
  const [inventory, setInventory] = React.useState<TInventoryList>(INVENTORY_OPTS);
  const container = React.useRef<HTMLDivElement>(null);
  const [form, setForm] = React.useState<FormTarget | null>(null);
  const [table, setTable] = React.useState<TTableOptsData | null>(null);
  const [pending, setPending] = React.useState<TOtherOrdersOptsData | null>(null);
  const [deletion, setDeletion] = React.useState<Deletion | null>(null);

  React.useEffect(() => {
    const load = async () => {
      setInventory((await storage.getItem<TInventoryList>("inventory_list")) || INVENTORY_OPTS);
    };

    void load();
    return onStorageChange("inventory_list", () => void load());
  }, []);

  const editPending = async (row: TOtherOrdersOptsData) => {
    const session = row.is_table ? await getTableRecord(row.id) : undefined;
    if (session) setTable(session);
    else {
      // revenue_date is only worked out for this screen and must not be saved.
      const entry = { ...row } as TOtherOrdersOptsData & { revenue_date?: string };
      delete entry.revenue_date;
      setPending(entry);
    }
  };

  return (
    <div ref={container} className='space-y-4'>
      <Section title='Summary'>
        <DailyBreakdown
          totals={{
            tables: getTotalAmount(data.tableHistory),
            orders: getTotalAmount(data.orders),
            plasada: getTotalAmount(data.plasada),
            locker: getTotalAmount(data.lockerPayments),
            pending: getTotalAmount(data.pendingPayment),
            expenses: getTotalAmount(data.expenses),
          }}
        />
        <div className='flex flex-wrap gap-2'>
          {SECTIONS.map(({ title, key }) => (
            <Button
              key={title}
              variant='outline'
              className='cursor-pointer'
              onClick={() =>
                container.current?.querySelector(`[aria-label="${title}"]`)?.scrollIntoView({ behavior: "smooth" })
              }
            >
              {title} ({data[key].length})
            </Button>
          ))}
        </div>
      </Section>

      <DaySection
        title='Tables'
        total={getTotalAmount(data.tableHistory)}
        rows={data.tableHistory}
        describe={(row) => ({
          title: row.label,
          detail: describeTable(row),
          amount: parseAmount(row.amount),
        })}
        onAdd={() => setForm({ kind: "table", record: null })}
        onEdit={setTable}
        onDelete={(row) =>
          setDeletion({
            name: row.label || "this table",
            amount: row.amount,
            note: `Its payments and unpaid balance are deleted too.${
              row.membership_user_id ? " Membership stamps and rewards stay as they are." : ""
            }`,
            run: () => deleteTable(row.id),
          })
        }
      />

      <DaySection
        title='Orders'
        total={getTotalAmount(data.orders)}
        rows={data.orders}
        describe={(row) => {
          const { title, detail, amount } = describeOrder(row, inventory);
          return { when: getTime(row.date), title, detail: joinDetails(detail, getMethod(row.mop) || "Unpaid"), amount };
        }}
        onAdd={() => setForm({ kind: "order", record: null })}
        onEdit={(record) => setForm({ kind: "order", record })}
        onDelete={(row) =>
          setDeletion({
            name: `${row.name || "this order"} ${getItemLabel(row.item || "", inventory)}`.trim(),
            amount: row.amount,
            run: () => deleteOrder(row.id),
          })
        }
      />

      <DaySection
        title='Expenses'
        total={getTotalAmount(data.expenses)}
        rows={data.expenses}
        describe={(row) => ({ when: getTime(row.date), ...describeEntry("expense", row) })}
        onAdd={() => setForm({ kind: "expense", record: null })}
        onEdit={(record) => setForm({ kind: "expense", record })}
        onDelete={(row) =>
          setDeletion({ name: row.label || "this expense", amount: row.amount, run: () => deleteExpense(row.id || "") })
        }
      />

      <DaySection
        title='Remarks'
        rows={data.remarks}
        describe={(row) => ({ when: getTime(row.date), ...describeEntry("remark", row) })}
        onAdd={() => setForm({ kind: "remark", record: null })}
        onEdit={(record) => setForm({ kind: "remark", record })}
        onDelete={(row) => setDeletion({ name: row.label || "this remark", run: () => deleteRemark(row.id || "") })}
      />

      <DaySection
        title='Plasada'
        total={getTotalAmount(data.plasada)}
        rows={data.plasada}
        describe={(row) => {
          const { title, detail, amount } = describeEntry("plasada", row);
          return { when: getTime(row.date), title, detail: joinDetails(detail, getMethod(row.mop)), amount };
        }}
        onAdd={() => setForm({ kind: "plasada", record: null })}
        onEdit={(record) => setForm({ kind: "plasada", record })}
        onDelete={(row) =>
          setDeletion({
            name: `Plasada ${row.remarks || ""}`.trim(),
            amount: row.amount,
            run: () => deletePlasada(row.id || ""),
          })
        }
      />

      <DaySection
        title='Locker Payments'
        total={getTotalAmount(data.lockerPayments)}
        rows={data.lockerPayments}
        describe={(row) => ({
          when: getTime(row.date),
          title: `#${row.lockerNo.replace(/^#/, "")} ${row.userName}`,
          detail: joinDetails(`${row.months} ${row.months === 1 ? "month" : "months"}`, getMethod(row.mop), row.remarks),
          amount: parseAmount(row.amount),
        })}
        onAdd={() => setForm({ kind: "locker", record: null })}
        onEdit={(record) => setForm({ kind: "locker", record })}
        onDelete={(row) =>
          setDeletion({
            name: `${row.userName}'s locker payment`,
            amount: row.amount,
            note: "The locker's due date may move back.",
            run: () => deleteLockerPayment(row.lockerId, row.id),
          })
        }
      />

      <DaySection
        title='Not Yet Paid'
        total={getTotalAmount(data.pendingPayment)}
        rows={data.pendingPayment}
        describe={(row) => ({
          when: getTime(row.date),
          title: row.is_plasada ? "Plasada" : row.name || "No name",
          detail: joinDetails(!row.is_table && !row.is_plasada && row.item, row.remarks, row.parada && `Parada ${row.parada}`),
          amount: parseAmount(row.amount),
        })}
        onAdd={() => setForm({ kind: "order", record: null, unpaid: true })}
        onEdit={(row) => void editPending(row)}
        onDelete={(row) =>
          setDeletion({
            name: row.is_plasada ? `Plasada ${row.remarks || ""}`.trim() : row.name || "this record",
            amount: row.amount,
            note: row.is_table
              ? "The table stays in the history, but this unpaid amount is taken off its total."
              : `The ${row.is_plasada ? "plasada" : "order"} is deleted too.`,
            run: () => deletePending(row),
          })
        }
      />

      {form && <RecordForm target={form} dayStart={dayStart} inventory={inventory} onClose={() => setForm(null)} />}

      {table && (
        <TableEdit
          setIsOpen={() => setTable(null)}
          currentTable={table}
          withPayment
          withMembership
          onConfirm={async (changes) => {
            await saveTable(table, changes);
            setTable(null);
          }}
        />
      )}

      {pending && <EditPending entry={pending} inventoryOpts={inventory} onClose={() => setPending(null)} />}

      {deletion && (
        <ConfirmModal
          title={`Delete ${deletion.name}?`}
          onConfirm={deletion.run}
          onClose={() => setDeletion(null)}
        >
          {deletion.amount !== undefined && <b>{peso(parseAmount(deletion.amount))}. </b>}
          {deletion.note} This cannot be undone.
        </ConfirmModal>
      )}
    </div>
  );
}
