"use client";

import React from "react";
import dayjs from "dayjs";
import storage, { onStorageChange, updateStorageItem } from "@/lib/localforage";
import { parseAmount } from "@/lib/utils";
import Payment from "../payment";
import { ConfirmModal } from "../shared/modal";
import PersonAmountForm, { type PersonAmount } from "../shared/person-amount-form";
import {
  AddButton,
  EmptyState,
  joinDetails,
  peso,
  RecordList,
  RecordRow,
  SearchInput,
  Section,
  Tabs,
} from "../shared/section";
import type { TUtangEntry, TUtangList, TUtangPaymentMethod } from "../tables/types";

const STORAGE_KEY = "utang_list";
const METHODS: Record<string, TUtangPaymentMethod> = { cash: "Cash", maya: "Maya", gcash: "GCash" };

const getOwed = (item: TUtangEntry) => parseAmount(item.paidAt ? (item.paidAmount ?? item.amount) : item.amount);
const sumOwed = (items: TUtangList) => items.reduce((total, item) => total + getOwed(item), 0);
const formatDate = (date?: string) => (date && dayjs(date).isValid() ? dayjs(date).format("MMM D, YYYY") : "No date");

const update = (change: (current: TUtangList) => TUtangList) =>
  updateStorageItem<TUtangList>(STORAGE_KEY, change, []);

const updateEntry = (id: string, change: (item: TUtangEntry) => TUtangEntry) =>
  update((current) => current.map((item) => (item.id === id ? change(item) : item)));

/** Choosing a payment method settles the utang today; clearing it makes the utang unpaid again. */
const setPayment = (id: string, method: string) =>
  updateEntry(id, (item) => {
    const mop = METHODS[method.toLowerCase()];
    if (!mop) return { ...item, mop: undefined, paidAt: undefined, paidAmount: undefined };
    if (item.paidAt) return { ...item, mop };
    return { ...item, mop, paidAt: dayjs().toISOString(), paidAmount: item.amount };
  });

export default function UtangList() {
  const [items, setItems] = React.useState<TUtangList>([]);
  const [tab, setTab] = React.useState<"unpaid" | "paid">("unpaid");
  const [search, setSearch] = React.useState("");
  const [form, setForm] = React.useState<{ entry: TUtangEntry | null } | null>(null);
  const [deleting, setDeleting] = React.useState<TUtangEntry | null>(null);

  React.useEffect(() => {
    const load = async () => setItems((await storage.getItem<TUtangList>(STORAGE_KEY)) || []);
    void load();
    return onStorageChange(STORAGE_KEY, () => void load());
  }, []);

  const unpaid = items.filter((item) => !item.paidAt);
  const paid = items
    .filter((item) => item.paidAt)
    .sort((a, b) => dayjs(b.paidAt).valueOf() - dayjs(a.paidAt).valueOf());
  const tabItems = tab === "unpaid" ? unpaid : paid;
  const query = search.trim().toLowerCase();
  const visible = tabItems.filter((item) => (item.name || "").toLowerCase().includes(query));

  const save = (values: PersonAmount) => {
    const entry = form?.entry;
    if (entry) return updateEntry(entry.id, (item) => ({ ...item, ...values }));
    return update((current) => [
      ...current,
      {
        ...values,
        id: dayjs().format("YYYY/MM/DD HH:mm:ss.SSS"),
        date: dayjs().format("YYYY/MM/DD hh:mm A"),
      },
    ]);
  };

  return (
    <Section
      title={tab === "unpaid" ? "Unpaid utang" : "Paid utang"}
      total={sumOwed(tabItems)}
      action={<AddButton label='Add utang' onClick={() => setForm({ entry: null })} />}
    >
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <Tabs
          value={tab}
          onChange={setTab}
          options={[
            { value: "unpaid", label: `Unpaid (${unpaid.length})` },
            { value: "paid", label: `Paid (${paid.length})` },
          ]}
        />
        <SearchInput label='Search name' value={search} onChange={setSearch} />
      </div>

      {visible.length > 0 ? (
        <RecordList>
          {visible.map((item) => (
            <RecordRow
              key={item.id}
              title={item.name || "No name"}
              detail={joinDetails(
                formatDate(item.date),
                item.paidAt && `Paid ${formatDate(item.paidAt)}`,
                item.remarks,
              )}
              payment={
                <Payment mop={item.mop?.toLowerCase() || ""} onPayClick={(method) => void setPayment(item.id, method)} />
              }
              amount={getOwed(item)}
              onEdit={() => setForm({ entry: item })}
              onDelete={() => setDeleting(item)}
            />
          ))}
        </RecordList>
      ) : (
        <EmptyState>{query ? "No name matches your search." : `No ${tab} utang.`}</EmptyState>
      )}

      {form && (
        <PersonAmountForm
          title={form.entry ? "Edit utang" : "Add utang"}
          initial={form.entry || undefined}
          isAmountLocked={Boolean(form.entry?.paidAt)}
          onSave={save}
          onClose={() => setForm(null)}
        />
      )}
      {deleting && (
        <ConfirmModal
          title={`Delete ${deleting.name || "this utang"}?`}
          onConfirm={() => update((current) => current.filter((item) => item.id !== deleting.id))}
          onClose={() => setDeleting(null)}
        >
          {peso(getOwed(deleting))} from {formatDate(deleting.date)}. This cannot be undone.
        </ConfirmModal>
      )}
    </Section>
  );
}
