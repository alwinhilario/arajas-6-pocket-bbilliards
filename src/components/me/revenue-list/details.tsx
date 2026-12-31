import React from "react";
import type dayjs from "dayjs";
import { FaPlus, FaTrash } from "react-icons/fa";
import { MdEdit } from "react-icons/md";
import { INVENTORY_OPTS } from "@/app/constants";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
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
import { convertCurrency, getTotalAmount, parseAmount } from "@/lib/utils";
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

const hasId = (row: { id?: string }): row is { id: string } => Boolean(row.id);

function Section<T extends { id?: string }>({
  title,
  total,
  columns,
  rows,
  renderCells,
  onAdd,
  onEdit,
  onDelete,
}: {
  title: string;
  total?: number;
  columns: string[];
  rows: T[];
  renderCells: (row: T) => React.ReactNode[];
  onAdd: () => void;
  onEdit: (row: T) => void;
  onDelete: (row: T) => void;
}) {
  return (
    <section aria-label={title} className='border rounded p-4 border-black/30'>
      <div className='mb-2 flex items-center gap-3'>
        <h2 className='text-lg font-semibold'>{title}</h2>
        {total !== undefined && <span className='font-semibold text-muted-foreground'>{convertCurrency(total)}</span>}
        <Button size='lg' className='ml-auto cursor-pointer' aria-label={`Add to ${title}`} onClick={onAdd}>
          <FaPlus className='h-3 w-3' />
          Add
        </Button>
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            {columns.map((column) => (
              <TableHead key={column}>{column}</TableHead>
            ))}
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row, index) => (
            <TableRow key={row.id || index}>
              {renderCells(row).map((cell, cellIndex) => (
                <TableCell key={columns[cellIndex]}>{cell}</TableCell>
              ))}
              <TableCell>
                {hasId(row) && (
                  <div className='flex justify-end gap-2'>
                    <Button
                      variant='outline'
                      size='lg'
                      className='cursor-pointer'
                      aria-label='Edit'
                      onClick={() => onEdit(row)}
                    >
                      <MdEdit className='h-4 w-4' />
                    </Button>
                    <Button
                      variant='destructive'
                      size='lg'
                      className='cursor-pointer'
                      aria-label='Delete'
                      onClick={() => onDelete(row)}
                    >
                      <FaTrash className='h-4 w-4' />
                    </Button>
                  </div>
                )}
              </TableCell>
            </TableRow>
          ))}
          {rows.length === 0 && (
            <TableRow>
              <TableCell colSpan={columns.length + 1} className='text-center text-muted-foreground'>
                No records
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </section>
  );
}

export default function DailyReport({ data, dayStart }: { data: DayRecords; dayStart: dayjs.Dayjs }) {
  const [inventory, setInventory] = React.useState<TInventoryList>(INVENTORY_OPTS);
  const [form, setForm] = React.useState<FormTarget | null>(null);
  const [table, setTable] = React.useState<TTableOptsData | null>(null);
  const [pending, setPending] = React.useState<TOtherOrdersOptsData | null>(null);
  const [deletion, setDeletion] = React.useState<Deletion | null>(null);
  const [isDeleting, setIsDeleting] = React.useState(false);
  const [deleteError, setDeleteError] = React.useState("");

  React.useEffect(() => {
    const load = async () => {
      setInventory((await storage.getItem<TInventoryList>("inventory_list")) || INVENTORY_OPTS);
    };

    void load();
    return onStorageChange("inventory_list", () => void load());
  }, []);

  const askDelete = (next: Deletion) => {
    setDeleteError("");
    setDeletion(next);
  };

  const confirmDelete = async () => {
    if (!deletion) return;
    setIsDeleting(true);
    try {
      await deletion.run();
      setDeletion(null);
    } catch (error) {
      console.error("Unable to delete the record.", error);
      setDeleteError("Unable to delete. Please try again.");
    } finally {
      setIsDeleting(false);
    }
  };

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

  const inventoryLabel = (value: string) => inventory.find((option) => option.value === value)?.label;

  return (
    <div className='space-y-8'>
      <Section
        title='Orders'
        total={getTotalAmount(data.orders)}
        columns={["Name", "Item", "Quantity", "Amount", "MOP", "Remarks", "Date"]}
        rows={data.orders}
        renderCells={(row) => [
          row.name,
          inventoryLabel(row.item) || "N/A",
          row.quantity || "-",
          `₱${row.amount}`,
          row.mop || "-",
          row.remarks || "-",
          row.date,
        ]}
        onAdd={() => setForm({ kind: "order", record: null })}
        onEdit={(record) => setForm({ kind: "order", record })}
        onDelete={(row) =>
          askDelete({
            name: `${row.name || "this order"} ${inventoryLabel(row.item) || ""}`.trim(),
            amount: row.amount,
            run: () => deleteOrder(row.id),
          })
        }
      />

      <Section
        title='Expenses'
        total={getTotalAmount(data.expenses)}
        columns={["Label", "Amount", "Remarks", "Date"]}
        rows={data.expenses}
        renderCells={(row) => [row.label, `₱${row.amount}`, row.remarks || "-", row.date]}
        onAdd={() => setForm({ kind: "expense", record: null })}
        onEdit={(record) => setForm({ kind: "expense", record })}
        onDelete={(row) =>
          askDelete({ name: row.label || "this expense", amount: row.amount, run: () => deleteExpense(row.id || "") })
        }
      />

      <Section
        title='Remarks'
        columns={["Label", "Remarks", "Date"]}
        rows={data.remarks}
        renderCells={(row) => [row.label, row.remarks, row.date]}
        onAdd={() => setForm({ kind: "remark", record: null })}
        onEdit={(record) => setForm({ kind: "remark", record })}
        onDelete={(row) => askDelete({ name: row.label || "this remark", run: () => deleteRemark(row.id || "") })}
      />

      <Section
        title='Plasada'
        total={getTotalAmount(data.plasada)}
        columns={["Label", "Amount", "MOP", "Remarks", "Date"]}
        rows={data.plasada}
        renderCells={(row) => [
          row.label || "-",
          row.amount || "-",
          <span key='mop' className='capitalize'>
            {row.mop || "-"}
          </span>,
          row.remarks,
          row.date,
        ]}
        onAdd={() => setForm({ kind: "plasada", record: null })}
        onEdit={(record) => setForm({ kind: "plasada", record })}
        onDelete={(row) =>
          askDelete({
            name: `Plasada ${row.remarks || ""}`.trim(),
            amount: row.amount,
            run: () => deletePlasada(row.id || ""),
          })
        }
      />

      <Section
        title='Table History'
        total={getTotalAmount(data.tableHistory)}
        columns={["Table", "Time In", "Time Out", "Hours", "Rate", "MOP", "Others", "Total", "Remarks"]}
        rows={data.tableHistory}
        renderCells={(row) => [
          row.label,
          row.in,
          row.out,
          row.hours,
          `₱${row.table_rates}`,
          <span key='mop' className='uppercase'>
            {(Array.isArray(row.mop) ? row.mop : [])
              .filter((payment) => payment?.label && payment?.amount)
              .map((payment) => `${payment.label} (${convertCurrency(parseAmount(payment.amount), false)})`)
              .join(", ") || "-"}
          </span>,
          <div key='others' className='min-w-40 space-y-1'>
            {(Array.isArray(row.others) ? row.others : [])
              .filter((other) => other?.item || other?.amount)
              .map((other, index) => (
                <div key={index}>
                  {other.item}
                  {Number(other.quantity) > 1 ? ` x${other.quantity}` : ""} - ₱{other.amount}
                </div>
              ))}
          </div>,
          <span key='total' className='font-medium'>
            ₱{row.amount}
          </span>,
          row.remarks || "-",
        ]}
        onAdd={() => setForm({ kind: "table", record: null })}
        onEdit={setTable}
        onDelete={(row) =>
          askDelete({
            name: row.label || "this table",
            amount: row.amount,
            note: `Its payments and unpaid balance are deleted too.${
              row.membership_user_id ? " Membership stamps and rewards stay as they are." : ""
            }`,
            run: () => deleteTable(row.id),
          })
        }
      />

      <Section
        title='Locker Payments'
        total={getTotalAmount(data.lockerPayments)}
        columns={["User Name", "Locker No.", "Months", "MOP", "Amount", "Remarks", "Date"]}
        rows={data.lockerPayments}
        renderCells={(row) => [
          row.userName,
          `#${row.lockerNo.replace(/^#/, "")}`,
          row.months,
          <span key='mop' className='uppercase'>
            {row.mop || "-"}
          </span>,
          `₱${row.amount}`,
          row.remarks || "-",
          row.date,
        ]}
        onAdd={() => setForm({ kind: "locker", record: null })}
        onEdit={(record) => setForm({ kind: "locker", record })}
        onDelete={(row) =>
          askDelete({
            name: `${row.userName}'s locker payment`,
            amount: row.amount,
            note: "The locker's due date may move back.",
            run: () => deleteLockerPayment(row.lockerId, row.id),
          })
        }
      />

      <Section
        title='Pending Payments'
        total={getTotalAmount(data.pendingPayment)}
        columns={["Name", "Amount", "Remarks", "Date"]}
        rows={data.pendingPayment}
        renderCells={(row) => [
          <span key='name' className={row.is_plasada ? "font-bold text-amber-800" : undefined}>
            {row.is_plasada ? "Plasada (Pending)" : row.name}
          </span>,
          `₱${row.amount}`,
          row.is_plasada
            ? [row.remarks, row.parada ? `Parada: ${row.parada}` : ""].filter(Boolean).join(" • ") || "-"
            : row.remarks || "-",
          row.date,
        ]}
        onAdd={() => setForm({ kind: "order", record: null, unpaid: true })}
        onEdit={(row) => void editPending(row)}
        onDelete={(row) =>
          askDelete({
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
        <div
          className='fixed inset-0 z-50 flex cursor-pointer items-start justify-center bg-black/90 pt-60'
          onClick={() => setDeletion(null)}
        >
          <Card
            role='dialog'
            aria-modal='true'
            aria-label='Delete record'
            className='w-[420px] cursor-default p-5'
            onClick={(event) => event.stopPropagation()}
          >
            <div className='space-y-2 pb-3 text-base'>
              <div>
                Delete <b>{deletion.name}</b>
                {deletion.amount !== undefined && <> ({convertCurrency(parseAmount(deletion.amount))})</>}?
              </div>
              <div className='text-sm text-gray-500'>{deletion.note} This cannot be undone.</div>
              {deleteError && (
                <p role='alert' className='text-sm font-semibold text-red-600'>
                  {deleteError}
                </p>
              )}
            </div>
            <div className='flex gap-2'>
              <Button
                size='xl'
                variant='destructive'
                className='flex-1 cursor-pointer font-bold'
                disabled={isDeleting}
                onClick={() => void confirmDelete()}
              >
                Delete
              </Button>
              <Button
                size='xl'
                variant='outline'
                className='flex-1 cursor-pointer'
                onClick={() => setDeletion(null)}
              >
                Cancel
              </Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
