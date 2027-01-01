"use client";

import React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import storage, { onStorageChange, updateStorageItem } from "@/lib/localforage";
import { Field, FormButtons, FormError, Modal } from "../shared/modal";
import type { TTableOptsData } from "./types";

const STORAGE_KEY = "table_reservations";

/** Who reserved each table, by the table's value. Kept apart from the tables, so it never ends up in the history. */
type TReservations = Record<string, string>;

export const useReservations = () => {
  const [reservations, setReservations] = React.useState<TReservations>({});

  React.useEffect(() => {
    const load = async () => setReservations((await storage.getItem<TReservations>(STORAGE_KEY)) || {});
    void load();
    return onStorageChange(STORAGE_KEY, () => void load());
  }, []);

  return reservations;
};

const reserveTable = (table: string, name: string) =>
  updateStorageItem<TReservations>(STORAGE_KEY, (current) => ({ ...current, [table]: name }), {});

export const removeReservation = (table: string) =>
  updateStorageItem<TReservations>(
    STORAGE_KEY,
    (current) => Object.fromEntries(Object.entries(current).filter(([key]) => key !== table)),
    {},
  );

/** Asks who the table is for. A table that is already reserved can be renamed or freed here. */
export default function TableReserve({
  table,
  reservedFor = "",
  onClose,
}: {
  table: TTableOptsData;
  reservedFor?: string;
  onClose: () => void;
}) {
  const [name, setName] = React.useState(reservedFor);
  const [error, setError] = React.useState("");
  const [isSaving, setIsSaving] = React.useState(false);

  const run = async (change: () => Promise<unknown>) => {
    setIsSaving(true);
    try {
      await change();
      onClose();
    } catch (saveError) {
      console.error("Unable to save the reservation.", saveError);
      setError("Unable to save. Please try again.");
      setIsSaving(false);
    }
  };

  const save = () => {
    if (isSaving) return;
    if (!name.trim()) return setError("Enter the name.");
    void run(() => reserveTable(table.value, name.trim()));
  };

  return (
    <Modal
      size='sm'
      title={`Reserve ${table.label}`}
      closeOnBackdrop={false}
      onClose={onClose}
      footer={<FormButtons saveLabel={reservedFor ? "Save" : "Reserve"} isSaving={isSaving} onClose={onClose} onSave={save} />}
    >
      <div className='space-y-3'>
        <Field label='Name'>
          <Input
            aria-label='Name'
            value={name}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") save();
            }}
          />
        </Field>
        {reservedFor && (
          <Button
            size='xl'
            variant='destructive'
            className='w-full cursor-pointer'
            disabled={isSaving}
            onClick={() => void run(() => removeReservation(table.value))}
          >
            Remove reservation
          </Button>
        )}
        <FormError>{error}</FormError>
      </div>
    </Modal>
  );
}
