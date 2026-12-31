"use client";

import React from "react";
import dayjs from "dayjs";
import { ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import storage, { onStorageChange, updateStorageItem } from "@/lib/localforage";
import { getTotalAmount } from "@/lib/utils";
import DayGroups, { groupByDate } from "../day-groups";
import { getTime } from "../day-records/describe";
import { ConfirmModal, Modal } from "../shared/modal";
import PersonAmountForm, { type PersonAmount } from "../shared/person-amount-form";
import { AddButton, EmptyState, peso, RecordList, RecordRow, Section } from "../shared/section";
import type { TBaleEntry, TBaleList } from "../tables/types";

const STORAGE_KEY = "bale_list";
const FIRST_CUTOFF_LAST_DAY = 15;

const splitByCutoff = (items: TBaleList) => ({
  first: items.filter((item) => dayjs(item.date).date() <= FIRST_CUTOFF_LAST_DAY),
  second: items.filter((item) => dayjs(item.date).date() > FIRST_CUTOFF_LAST_DAY),
});

const getMonthTitle = (month: string) => (month ? dayjs(`${month}-01`).format("MMMM YYYY") : "No date");
const countEntries = (count: number) => `${count} ${count === 1 ? "entry" : "entries"}`;

export default function BaleList() {
  const [items, setItems] = React.useState<TBaleList>([]);
  const [viewMonth, setViewMonth] = React.useState<string | null>(null);
  const [form, setForm] = React.useState<{ entry: TBaleEntry | null } | null>(null);
  const [deleting, setDeleting] = React.useState<TBaleEntry | null>(null);

  React.useEffect(() => {
    const load = async () => setItems((await storage.getItem<TBaleList>(STORAGE_KEY)) || []);
    void load();
    return onStorageChange(STORAGE_KEY, () => void load());
  }, []);

  const save = (values: PersonAmount) => {
    const entry = form?.entry;
    return updateStorageItem<TBaleList>(
      STORAGE_KEY,
      (current) =>
        entry
          ? current.map((item) => (item.id === entry.id ? { ...item, ...values } : item))
          : [
              ...current,
              {
                ...values,
                id: dayjs().format("YYYY/MM/DD HH:mm:ss.SSS"),
                date: dayjs().format("YYYY/MM/DD hh:mm A"),
              },
            ],
      [],
    );
  };

  const months = groupByDate(items, "YYYY-MM");
  const viewItems = months.find(([month]) => month === viewMonth)?.[1] || [];

  const renderEntries = (entries: TBaleList) => (
    <DayGroups
      items={entries}
      renderItem={(item) => (
        <RecordRow
          when={getTime(item.date)}
          title={item.name || "No name"}
          detail={item.remarks}
          amount={Number(item.amount) || 0}
          onEdit={() => setForm({ entry: item })}
          onDelete={() => setDeleting(item)}
        />
      )}
    />
  );

  const renderCutoff = (title: string, days: string, entries: TBaleList) => (
    <section aria-label={title} className='space-y-3'>
      <h3 className='flex flex-wrap items-baseline gap-x-3 border-b-2 border-primary pb-1.5'>
        <span className='text-xl font-bold'>{title}</span>
        <span className='text-muted-foreground'>{days}</span>
        <span className='ml-auto text-xl font-bold tabular-nums'>{peso(getTotalAmount(entries))}</span>
      </h3>
      {entries.length > 0 ? renderEntries(entries) : <EmptyState>No bale in this cut-off.</EmptyState>}
    </section>
  );

  const renderMonthDetails = (month: string) => {
    if (!month) return renderEntries(viewItems);
    const { first, second } = splitByCutoff(viewItems);
    const start = dayjs(`${month}-01`);
    return (
      <div className='grid gap-8 lg:grid-cols-2 lg:gap-6'>
        {renderCutoff("1st cut-off", `${start.format("MMM")} 1–${FIRST_CUTOFF_LAST_DAY}`, first)}
        {renderCutoff(
          "2nd cut-off",
          `${start.format("MMM")} ${FIRST_CUTOFF_LAST_DAY + 1}–${start.daysInMonth()}`,
          second,
        )}
      </div>
    );
  };

  return (
    <Section
      title='Bale by month'
      total={getTotalAmount(items)}
      action={<AddButton label='Add bale' onClick={() => setForm({ entry: null })} />}
    >
      {months.length > 0 ? (
        <RecordList>
          {months.map(([month, entries]) => {
            const { first, second } = splitByCutoff(entries);
            return (
              <RecordRow
                key={month}
                title={<span className='text-lg'>{getMonthTitle(month)}</span>}
                detail={
                  month
                    ? `1st cut-off ${peso(getTotalAmount(first))} · 2nd cut-off ${peso(getTotalAmount(second))}`
                    : countEntries(entries.length)
                }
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
            );
          })}
        </RecordList>
      ) : (
        <EmptyState>No bale yet.</EmptyState>
      )}

      {viewMonth !== null && (
        <Modal
          size='xl'
          title={`Bale · ${getMonthTitle(viewMonth)}`}
          description={`${countEntries(viewItems.length)} · Total ${peso(getTotalAmount(viewItems))}`}
          onClose={() => setViewMonth(null)}
        >
          {renderMonthDetails(viewMonth)}
        </Modal>
      )}
      {form && (
        <PersonAmountForm
          title={form.entry ? "Edit bale" : "Add bale"}
          initial={form.entry || undefined}
          onSave={save}
          onClose={() => setForm(null)}
        />
      )}
      {deleting && (
        <ConfirmModal
          title={`Delete ${deleting.name || "this bale"}?`}
          onConfirm={() =>
            updateStorageItem<TBaleList>(
              STORAGE_KEY,
              (current) => current.filter((item) => item.id !== deleting.id),
              [],
            )
          }
          onClose={() => setDeleting(null)}
        >
          {peso(Number(deleting.amount) || 0)} from {dayjs(deleting.date).format("MMM D, YYYY")}. This cannot be undone.
        </ConfirmModal>
      )}
    </Section>
  );
}
