"use client";

import React from "react";
import dayjs from "dayjs";
import { INVENTORY_OPTS } from "@/app/constants";
import { getSessionDateRange } from "@/app/provider";
import storage, { onStorageChange } from "@/lib/localforage";
import { deleteExpense } from "@/lib/revenue-records";
import { getTotalAmount } from "@/lib/utils";
import DayGroups from "../day-groups";
import RecordForm from "../revenue-list/record-form";
import { ConfirmModal } from "../shared/modal";
import { AddButton, EmptyState, RecordRow, Section } from "../shared/section";
import type { TOutList } from "../tables/types";
import { describeEntry, getTime, type Entry } from "./describe";

/** Expenses that are not part of one day's income. */
export default function OverallExpenses() {
  const [items, setItems] = React.useState<TOutList>([]);
  const [form, setForm] = React.useState<{ record: Entry | null } | null>(null);
  const [deleting, setDeleting] = React.useState<Entry | null>(null);

  React.useEffect(() => {
    const load = async () => {
      setItems(((await storage.getItem<TOutList>("out_list")) || []).filter((item) => item?.is_all));
    };
    void load();
    return onStorageChange("out_list", () => void load());
  }, []);

  return (
    <Section
      title='Overall Expenses'
      description="Not taken from today's income."
      total={getTotalAmount(items)}
      action={
        <AddButton label='Add expense' aria-label='Add overall expense' onClick={() => setForm({ record: null })} />
      }
    >
      {items.length > 0 ? (
        <DayGroups
          items={items}
          renderItem={(item) => (
            <RecordRow
              when={getTime(item.date)}
              {...describeEntry("expense", item)}
              onEdit={item.id ? () => setForm({ record: item }) : undefined}
              onDelete={item.id ? () => setDeleting(item) : undefined}
            />
          )}
        />
      ) : (
        <EmptyState>No overall expenses yet.</EmptyState>
      )}

      {form && (
        <RecordForm
          target={{ kind: "expense", record: form.record, isOverall: true }}
          dayStart={getSessionDateRange(form.record ? dayjs(form.record.date) : dayjs()).date_from}
          inventory={INVENTORY_OPTS}
          onClose={() => setForm(null)}
        />
      )}
      {deleting && (
        <ConfirmModal
          title={`Delete ${describeEntry("expense", deleting).title}?`}
          onConfirm={() => deleteExpense(deleting.id || "")}
          onClose={() => setDeleting(null)}
        >
          This cannot be undone.
        </ConfirmModal>
      )}
    </Section>
  );
}
