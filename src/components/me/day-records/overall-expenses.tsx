"use client";

import React from "react";
import dayjs from "dayjs";
import { ChevronRight } from "lucide-react";
import { INVENTORY_OPTS } from "@/app/constants";
import { getSessionDateRange } from "@/app/provider";
import { Button } from "@/components/ui/button";
import storage, { onStorageChange } from "@/lib/localforage";
import { deleteExpense } from "@/lib/revenue-records";
import { getTotalAmount } from "@/lib/utils";
import DayGroups, { countEntries, getMonthTitle, groupByDate } from "../day-groups";
import RecordForm from "../revenue-list/record-form";
import { ConfirmModal, Modal } from "../shared/modal";
import { AddButton, EmptyState, peso, RecordList, RecordRow, Section } from "../shared/section";
import type { TOutList } from "../tables/types";
import { describeEntry, getTime, type Entry } from "./describe";

/** Expenses that are not part of one day's income. */
export default function OverallExpenses() {
  const [items, setItems] = React.useState<TOutList>([]);
  const [viewMonth, setViewMonth] = React.useState<string | null>(null);
  const [form, setForm] = React.useState<{ record: Entry | null; month?: string } | null>(null);
  const [deleting, setDeleting] = React.useState<Entry | null>(null);

  React.useEffect(() => {
    const load = async () => {
      setItems(((await storage.getItem<TOutList>("out_list")) || []).filter((item) => item?.is_all));
    };
    void load();
    return onStorageChange("out_list", () => void load());
  }, []);

  const months = groupByDate(items, "YYYY-MM");
  const viewItems = months.find(([month]) => month === viewMonth)?.[1] || [];

  return (
    <Section
      title='Overall Expenses by month'
      description="Not taken from today's income."
      total={getTotalAmount(items)}
      action={
        <AddButton label='Add expense' aria-label='Add overall expense' onClick={() => setForm({ record: null })} />
      }
    >
      {months.length > 0 ? (
        <RecordList>
          {months.map(([month, entries]) => (
            <RecordRow
              key={month}
              title={<span className='text-lg'>{getMonthTitle(month)}</span>}
              detail={countEntries(entries.length)}
              amount={getTotalAmount(entries)}
              actions={
                <Button
                  size='xl'
                  variant='outline'
                  className='cursor-pointer'
                  aria-label={`View details of ${getMonthTitle(month)}`}
                  onClick={() => setViewMonth(month)}
                >
                  View details <ChevronRight />
                </Button>
              }
            />
          ))}
        </RecordList>
      ) : (
        <EmptyState>No overall expenses yet.</EmptyState>
      )}

      {viewMonth !== null && (
        <Modal
          size='lg'
          title={`Overall Expenses · ${getMonthTitle(viewMonth)}`}
          description={`${countEntries(viewItems.length)} · Total ${peso(getTotalAmount(viewItems))}`}
          onClose={() => setViewMonth(null)}
        >
          {viewMonth && (
            <div className='flex justify-end pb-3'>
              <AddButton
                label='Add expense'
                aria-label={`Add expense in ${getMonthTitle(viewMonth)}`}
                onClick={() => setForm({ record: null, month: viewMonth })}
              />
            </div>
          )}
          {viewItems.length > 0 ? (
            <DayGroups
              items={viewItems}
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
            <EmptyState>No expenses left in this month.</EmptyState>
          )}
        </Modal>
      )}
      {form && (
        <RecordForm
          target={{ kind: "expense", record: form.record, isOverall: true, month: form.month }}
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
