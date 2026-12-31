import React from "react";
import { Input } from "@/components/ui/input";
import { Field, FormButtons, FormError, Modal } from "./modal";

export type PersonAmount = { name: string; amount: string; remarks: string };

/** Adds or edits a bale or utang entry. */
export default function PersonAmountForm({
  title,
  initial,
  isAmountLocked = false,
  onSave,
  onClose,
}: {
  title: string;
  initial?: PersonAmount;
  isAmountLocked?: boolean;
  onSave: (values: PersonAmount) => Promise<unknown>;
  onClose: () => void;
}) {
  const [form, setForm] = React.useState<PersonAmount>({
    name: initial?.name || "",
    amount: initial?.amount || "",
    remarks: initial?.remarks || "",
  });
  const [error, setError] = React.useState("");
  const [isSaving, setIsSaving] = React.useState(false);

  const change = (changes: Partial<PersonAmount>) => setForm((previous) => ({ ...previous, ...changes }));

  const save = async () => {
    if (!form.name.trim()) return setError("Enter the name.");
    if (!(Number(form.amount) > 0)) return setError("Enter an amount greater than 0.");

    setIsSaving(true);
    try {
      await onSave(form);
      onClose();
    } catch (saveError) {
      console.error(`Unable to save: ${title}`, saveError);
      setError("Unable to save. Please try again.");
      setIsSaving(false);
    }
  };

  return (
    <Modal
      size='sm'
      title={title}
      closeOnBackdrop={false}
      onClose={onClose}
      footer={<FormButtons isSaving={isSaving} onClose={onClose} onSave={() => void save()} />}
    >
      <div className='space-y-3'>
        <Field label='Name'>
          <Input aria-label='Name' value={form.name} onChange={(event) => change({ name: event.target.value })} />
        </Field>
        <Field label='Amount'>
          <Input
            aria-label='Amount'
            type='number'
            min='0'
            disabled={isAmountLocked}
            value={form.amount}
            onChange={(event) => change({ amount: event.target.value })}
          />
        </Field>
        <Field label='Remarks (optional)'>
          <Input
            aria-label='Remarks'
            value={form.remarks}
            onChange={(event) => change({ remarks: event.target.value })}
          />
        </Field>
        <FormError>{error}</FormError>
      </div>
    </Modal>
  );
}
