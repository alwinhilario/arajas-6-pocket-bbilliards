import React from "react";
import { Check, ChevronRight, Eye } from "lucide-react";
import storage, { onStorageChange, updateStorageItem } from "@/lib/localforage";
import {
  TInventoryList,
  TOtherOrdersOpts,
  TOtherOrdersOptsData,
  TTableOpts,
  TTableOptsData,
} from "../tables/types";
import { INVENTORY_OPTS } from "@/app/constants";
import dayjs from "dayjs";
import Payment from "../payment";
import { Button } from "@/components/ui/button";
import { getItemLabel } from "../day-records/describe";
import { ConfirmModal, Modal } from "../shared/modal";
import { EmptyState, joinDetails, peso, RecordList, RecordRow, SearchInput, Section } from "../shared/section";
import TableSummary from "../tables/table-summary";
import { cn, parseAmount } from "@/lib/utils";
import { recordPaidPendingPayments, removePaidPendingPaymentAudit } from "@/lib/pending-payment-audit";
import { syncUnpaidOrdersToPending } from "@/lib/order-pending";
import {
  syncUnpaidPlasadaToPending,
  updatePlasadaPaymentMethod,
} from "@/lib/plasada-pending";
import { saveTimedOutTable } from "@/lib/table-pending";
import { deletePending } from "@/lib/revenue-records";
import EditPending from "./edit-pending";
import TableEdit from "../tables/table-edit";
import {
  formatPendingRemarksWithMemberName,
  settleMembershipForPaidTableIds,
} from "@/lib/membership-rewards";

const isNonEmptyPendingEntry = (
  entry: TOtherOrdersOptsData | null | undefined,
): entry is TOtherOrdersOptsData =>
  Boolean(
    entry && (entry.name || entry.item || entry.amount || entry.date || entry.remarks || entry.is_plasada),
  );

/** Older table records have no is_table mark, only the table's name. */
export const isTableEntry = (entry: TOtherOrdersOptsData) =>
  Boolean(entry.is_table) || (entry.name || "").toLowerCase().includes("table");

/** What is still owed: a record marked paid no longer counts. */
const getUnpaidTotal = (entries: TOtherOrdersOptsData[]) =>
  entries.reduce((total, entry) => (entry.mop ? total : total + parseAmount(entry.amount)), 0);

const groupByName = (entries: TOtherOrdersOptsData[]) => {
  const groups = new Map<string, TOtherOrdersOptsData[]>();
  for (const entry of entries) {
    const name = entry.name || "";
    groups.set(name, [...(groups.get(name) || []), entry]);
  }
  return [...groups]
    .map(([name, items]) => ({
      name,
      items: items.sort((a, b) => (a.item || "").localeCompare(b.item || "")),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
};

const EXPANDABLE_STYLES = {
  /** Plasada and Tables: small, side by side until one is opened. */
  compact: {
    box: "",
    openBox: "",
    button: "min-h-11 bg-card px-3",
    openButton: "",
    title: "font-semibold",
    total: "font-semibold text-red-700",
    openTotal: "",
    body: "px-3 [&_li]:py-1",
  },
  /** A person: once opened, the name is a dark bar and a box holds everything that person owes. */
  person: {
    box: "rounded-none border-x-0 border-t-0 last:border-b-0",
    openBox: "m-2 overflow-hidden rounded-lg border-2 border-primary last:border-b-2",
    button: "min-h-11 rounded-none px-3",
    openButton: "bg-primary text-primary-foreground",
    title: "text-lg font-semibold capitalize",
    total: "text-lg font-semibold text-red-700",
    // A lighter red, readable on the dark bar.
    openTotal: "text-red-400",
    body: "pr-3 pl-10",
  },
};

/** A line that opens to show its records, with the count and what is still owed. */
function Expandable({
  title,
  items,
  isOpen,
  look,
  children,
}: {
  title: string;
  items: TOtherOrdersOptsData[];
  isOpen?: boolean;
  look: keyof typeof EXPANDABLE_STYLES;
  children: React.ReactNode;
}) {
  const [open, setOpen] = React.useState(Boolean(isOpen));
  const styles = EXPANDABLE_STYLES[look];

  return (
    <div
      role='group'
      aria-label={title}
      className={cn("self-start rounded-lg border", styles.box, open && ["col-span-full", styles.openBox])}
    >
      <button
        type='button'
        aria-expanded={open}
        className={cn("flex w-full cursor-pointer items-center gap-2 rounded-lg text-left", styles.button, open && styles.openButton)}
        onClick={() => setOpen(!open)}
      >
        <ChevronRight className={cn("size-5 shrink-0 transition-transform", open && "rotate-90")} />
        <span className={cn("min-w-0 flex-1 break-words", styles.title)}>{title}</span>
        <span className={cn("text-sm", open ? "opacity-80" : "text-muted-foreground")}>
          {items.length} {items.length === 1 ? "item" : "items"}
        </span>
        <span className={cn("min-w-24 text-right tabular-nums", styles.total, open && styles.openTotal)}>{peso(getUnpaidTotal(items))}</span>
      </button>
      {open && <div className={styles.body}>{children}</div>}
    </div>
  );
}

export default function NotPaidList() {
  const [tables, setTables] = React.useState<TOtherOrdersOpts>([]);
  const [allTablesList, setAllTablesList] = React.useState<TTableOpts>([]);
  const [inventoryOpts, setInventoryOpts] = React.useState<TInventoryList>(INVENTORY_OPTS);
  const [search, setSearch] = React.useState("");

  React.useEffect(() => {
    const load = async () => {
      const data = ((await storage.getItem("pending_payment")) || []) as TOtherOrdersOpts;
      const data1 = ((await storage.getItem("inventory_list")) || INVENTORY_OPTS) as TInventoryList;
      const allTables = ((await storage.getItem("all_tables_list")) || []) as TTableOpts;

      setTables(Array.isArray(data) ? data.filter(isNonEmptyPendingEntry) : []);
      setInventoryOpts(data1);
      setAllTablesList(allTables);
    };

    const syncAndLoad = async () => {
      await Promise.all([syncUnpaidPlasadaToPending(), syncUnpaidOrdersToPending()]);
      await load();
    };

    void syncAndLoad();
    const unsubscribe = onStorageChange(
      ["pending_payment", "inventory_list", "all_tables_list"],
      () => void load(),
    );
    // Changes made in another tab do not send an event here.
    const t = setInterval(() => void syncAndLoad(), 10_000);

    return () => {
      unsubscribe();
      clearInterval(t);
    };
  }, []);

  const getTable = async (id: string) => {
    const data = ((await storage.getItem("all_tables_list")) || []) as TTableOpts;

    return data?.find((x) => x?.id === id);
  };
  const [currentView, setCurrentView] = React.useState<TTableOptsData | null>(null);

  const syncSourcePaymentMethod = async (entry: TOtherOrdersOptsData, mop: string) => {
    if (entry.is_plasada) {
      await updatePlasadaPaymentMethod(entry.id, mop);
      return;
    }

    if (entry.is_table) {
      await updateStorageItem<TTableOpts>(
        "all_tables_list",
        (current) =>
          (Array.isArray(current) ? current : []).map((table) => {
            if (table?.id !== entry.id) return table;
            const existingMop = Array.isArray(table.mop)
              ? table.mop.filter(
                  (m) =>
                    m &&
                    m.remarks !== "Pending payment" &&
                    (Boolean(m.label) || Boolean(m.amount)),
                )
              : [];
            const nextMop = mop
              ? [...existingMop, { label: mop, amount: String(entry.amount || ""), remarks: "Pending payment" }]
              : existingMop.length > 0
                ? existingMop
                : [{ label: "", amount: "", remarks: "" }];
            return { ...table, mop: nextMop as TTableOpts[number]["mop"] };
          }),
        [],
      );
      return;
    }

    await updateStorageItem<TOtherOrdersOpts>(
      "other_orders",
      (current) =>
        (Array.isArray(current) ? current : []).map((order) =>
          order?.id === entry.id ? { ...order, mop } : order,
        ),
      [],
    );
  };

  const handlePaymentSelect = async (entry: TOtherOrdersOptsData, type: string) => {
    if (type) {
      await recordPaidPendingPayments([{ ...entry, mop: type }]);
    } else {
      await removePaidPendingPaymentAudit(entry.id);
    }

    await syncSourcePaymentMethod(entry, type);

    await updateStorageItem<TOtherOrdersOpts>(
      "pending_payment",
      (pendingPayments) =>
        pendingPayments.map((payment) => (payment.id === entry.id ? { ...payment, mop: type } : payment)),
      [],
    );

    setTables((prevState) => prevState?.map((xx) => (xx?.id === entry?.id ? { ...xx, mop: type } : xx)));
  };

  const handleRemovePending = async (entry: TOtherOrdersOptsData) => {
    await recordPaidPendingPayments([entry]);

    if (!entry.is_plasada) {
      await settleMembershipForPaidTableIds([entry.id]);
    }
    await syncSourcePaymentMethod(entry, entry.mop);

    const remainingPayments = await updateStorageItem<TOtherOrdersOpts>(
      "pending_payment",
      (pendingPayments) => pendingPayments.filter((payment) => payment.id !== entry.id),
      [],
    );
    setTables(remainingPayments.filter(isNonEmptyPendingEntry));
  };

  const [editing, setEditing] = React.useState<{ entry: TOtherOrdersOptsData; table?: TTableOptsData } | null>(null);
  const [deleting, setDeleting] = React.useState<TOtherOrdersOptsData | null>(null);

  const openEdit = async (entry: TOtherOrdersOptsData) => {
    setEditing({ entry, table: entry.is_table ? await getTable(entry.id) : undefined });
  };

  const handleDelete = async (entry: TOtherOrdersOptsData) => {
    await deletePending(entry);
    setTables((previous) => previous.filter((payment) => payment.id !== entry.id));
  };

  const describe = (entry: TOtherOrdersOptsData) => {
    if (entry.is_plasada) {
      const parada = entry.parada || entry.quantity;
      return { title: entry.remarks || "Plasada", detail: parada ? `Parada ${parada}` : "" };
    }
    const remarks = formatPendingRemarksWithMemberName(
      entry.remarks,
      entry.membership_user_name || allTablesList.find((table) => table?.id === entry.id)?.membership_user_name,
    );
    if (entry.is_table) return { title: entry.name || "Table", detail: remarks };
    const quantity = Number(entry.quantity) > 1 ? ` x${entry.quantity}` : "";
    const order = `${getItemLabel(entry.item, inventoryOpts) || "Order"}${quantity}`;
    return isTableEntry(entry)
      ? { title: entry.name, detail: joinDetails(order, remarks) }
      : { title: order, detail: remarks };
  };

  const renderEntry = (entry: TOtherOrdersOptsData) => {
    const isPaid = Boolean(entry.mop);
    const { title, detail } = describe(entry);

    return (
      <RecordRow
        key={entry.id}
        title={title}
        detail={joinDetails(
          dayjs(entry.date).isValid() && dayjs(entry.date).format("MMM D, YYYY h:mm A"),
          detail,
          isPaid && "Paid. Tap Done to take it off this list.",
        )}
        amount={parseAmount(entry.amount)}
        payment={<Payment mop={entry.mop || ""} onPayClick={(type) => void handlePaymentSelect(entry, type)} />}
        actions={
          <>
            {isTableEntry(entry) && (
              <Button
                variant='outline'
                size='icon-xl'
                className='cursor-pointer'
                aria-label='View details'
                onClick={async () => setCurrentView((await getTable(entry.id)) || null)}
              >
                <Eye />
              </Button>
            )}
            {isPaid && (
              <Button size='xl' className='cursor-pointer' onClick={() => void handleRemovePending(entry)}>
                <Check /> Done
              </Button>
            )}
          </>
        }
        onEdit={isPaid ? undefined : () => void openEdit(entry)}
        onDelete={isPaid ? undefined : () => setDeleting(entry)}
      />
    );
  };

  const query = search.trim().toLowerCase();
  const matches = (text?: string) => (text || "").toLowerCase().includes(query);

  const plasada = tables
    .filter((entry) => entry.is_plasada && (matches("plasada") || matches(entry.remarks)))
    .sort((a, b) => (a.date || "").localeCompare(b.date || ""));
  const others = tables.filter((entry) => !entry.is_plasada && matches(entry.name));
  const tableEntries = others
    .filter(isTableEntry)
    .sort(
      (a, b) =>
        (a.name || "").localeCompare(b.name || "", undefined, { numeric: true }) ||
        (a.date || "").localeCompare(b.date || ""),
    );
  const people = others.filter((entry) => !isTableEntry(entry));
  const isSearching = Boolean(query);
  const paidNote = <div className='py-3'><EmptyState>Everything is paid.</EmptyState></div>;

  return (
    <Section
      title='Who still has to pay'
      total={getUnpaidTotal(tables)}
      action={<SearchInput label='Search name' value={search} onChange={setSearch} />}
    >
      {isSearching && plasada.length + others.length === 0 ? (
        <EmptyState>No name matches your search.</EmptyState>
      ) : (
        // The key opens every match when a search starts.
        <div key={String(isSearching)} className='grid grid-cols-2 gap-3'>
          {[
            { title: "Plasada", items: plasada },
            { title: "Tables", items: tableEntries },
          ].map(
            ({ title, items }) =>
              (!isSearching || items.length > 0) && (
                <Expandable key={title} look='compact' title={title} items={items} isOpen={isSearching}>
                  {items.length > 0 ? <RecordList>{items.map(renderEntry)}</RecordList> : paidNote}
                </Expandable>
              ),
          )}
          {(!isSearching || people.length > 0) && (
            <div role='group' aria-label='Pending Payments' className='col-span-full rounded-lg border'>
              <div className='flex min-h-11 items-center gap-2 rounded-t-lg border-b bg-card px-3 font-semibold'>
                <h3 className='flex-1'>Pending Payments</h3>
                <span className='text-sm font-normal text-muted-foreground'>
                  {people.length} {people.length === 1 ? "item" : "items"}
                </span>
                <span className='min-w-24 text-right text-red-700 tabular-nums'>{peso(getUnpaidTotal(people))}</span>
              </div>
              <div>
                {people.length > 0 ? (
                  <div>
                    {groupByName(people).map(({ name, items }) => (
                      <Expandable key={name} look='person' title={name || "No name"} items={items} isOpen={isSearching}>
                        <RecordList>{items.map(renderEntry)}</RecordList>
                      </Expandable>
                    ))}
                  </div>
                ) : (
                  <div className='p-3'>{paidNote}</div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {editing &&
        (editing.table ? (
          <TableEdit
            setIsOpen={() => setEditing(null)}
            currentTable={editing.table}
            withPayment
            withMembership
            onConfirm={async (data) => {
              if (editing.table) await saveTimedOutTable(editing.table, data);
              setEditing(null);
            }}
          />
        ) : (
          <EditPending entry={editing.entry} inventoryOpts={inventoryOpts} onClose={() => setEditing(null)} />
        ))}

      {currentView && (
        <Modal size='sm' title={currentView.label} onClose={() => setCurrentView(null)}>
          <TableSummary data={currentView} />
        </Modal>
      )}

      {deleting && (
        <ConfirmModal
          title={`Delete the pending ${peso(parseAmount(deleting.amount))}?`}
          onConfirm={() => handleDelete(deleting)}
          onClose={() => setDeleting(null)}
        >
          <b>{deleting.is_plasada ? `Plasada ${deleting.remarks || ""}`.trim() : deleting.name || "This record"}</b>.{" "}
          {deleting.is_table
            ? "The table stays in the history, but this unpaid amount is taken off its total."
            : `The ${deleting.is_plasada ? "plasada" : "order"} is deleted too, so it no longer counts in revenue.`}{" "}
          This cannot be undone.
        </ConfirmModal>
      )}
    </Section>
  );
}
