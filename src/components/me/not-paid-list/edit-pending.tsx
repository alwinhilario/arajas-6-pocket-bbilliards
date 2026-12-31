import React from "react";
import { Input } from "@/components/ui/input";
import { InputSelect } from "@/components/ui/input-select";
import { QuantityStepper } from "@/components/ui/quantity-stepper";
import { Textarea } from "@/components/ui/textarea";
import { NAME_OPTS } from "@/app/constants";
import storage, { updateStorageItem } from "@/lib/localforage";
import { syncOrderItemChange } from "@/lib/order-pending";
import { computePlasadaAmount, syncPlasadaItemChange } from "@/lib/plasada-pending";
import { parseAmount } from "@/lib/utils";
import { computeAmountForQuantity, computeOrderAmount } from "../other-orders/order-utils";
import { Field, FormButtons, FormError, Modal } from "../shared/modal";
import type { TInventoryList, TOptions, TOtherOrdersOpts, TOtherOrdersOptsData, TOutList } from "../tables/types";

interface IProps {
  entry: TOtherOrdersOptsData;
  inventoryOpts: TInventoryList;
  onClose: () => void;
}

/** Edits a pending order or plasada. Tables use TableEdit so their rate is recalculated. */
export default function EditPending({ entry, inventoryOpts, onClose }: IProps) {
  const [nameOpts, setNameOpts] = React.useState<TOptions>([]);
  const [isSaving, setIsSaving] = React.useState(false);
  const [error, setError] = React.useState("");
  const [form, setForm] = React.useState(() => ({
    name: entry.name || "",
    // Pending entries store the product's label, while orders store its value.
    item: inventoryOpts.find((option) => option.label === entry.item)?.value || entry.item || "",
    quantity: entry.quantity || "",
    parada: entry.parada || "",
    amount: String(entry.amount ?? ""),
    remarks: entry.remarks || "",
  }));

  React.useEffect(() => {
    const load = async () => {
      setNameOpts((await storage.getItem<TOptions>("name_list")) || (NAME_OPTS as TOptions));
    };
    void load();
  }, []);

  const change = (changes: Partial<typeof form>) => setForm((previous) => ({ ...previous, ...changes }));

  const nameOptions = nameOpts.some((option) => option.value === form.name)
    ? nameOpts
    : [...(form.name ? [{ id: form.name, label: form.name, value: form.name }] : []), ...nameOpts];
  const itemOptions = inventoryOpts.map((option) => ({ label: option.label, value: option.value }));
  if (form.item && !itemOptions.some((option) => option.value === form.item)) {
    itemOptions.unshift({ label: form.item, value: form.item });
  }

  const saveOrder = async () => {
    const changes = {
      name: form.name,
      item: form.item,
      quantity: form.quantity,
      amount: form.amount,
      remarks: form.remarks,
    };
    await updateStorageItem<TOtherOrdersOpts>(
      "other_orders",
      (current) => current.map((order) => (order?.id === entry.id ? { ...order, ...changes } : order)),
      [],
    );
    await syncOrderItemChange({ ...entry, ...changes }, inventoryOpts);
  };

  const savePlasada = async () => {
    const changes = { label: form.parada, amount: form.amount, remarks: form.remarks };
    await updateStorageItem<TOutList>(
      "plasada_list",
      (current) => current.map((item) => (item?.id === entry.id ? { ...item, ...changes } : item)),
      [],
    );
    await syncPlasadaItemChange({ id: entry.id, date: entry.date, mop: "", ...changes });
  };

  // Only reached for a table whose session is no longer in the table history.
  const saveTableBalance = () =>
    updateStorageItem<TOtherOrdersOpts>(
      "pending_payment",
      (current) =>
        current.map((payment) =>
          payment?.id === entry.id ? { ...payment, amount: form.amount, remarks: form.remarks } : payment,
        ),
      [],
    );

  const save = async () => {
    if (parseAmount(form.amount) <= 0) {
      setError("Enter an amount greater than 0.");
      return;
    }

    setIsSaving(true);
    try {
      if (entry.is_plasada) await savePlasada();
      else if (entry.is_table) await saveTableBalance();
      else await saveOrder();
      onClose();
    } catch (saveError) {
      console.error("Unable to save the pending payment.", saveError);
      setError("Unable to save. Please try again.");
      setIsSaving(false);
    }
  };

  const isOrder = !entry.is_plasada && !entry.is_table;

  return (
    <Modal
      size='sm'
      title={`Edit ${entry.is_plasada ? "Plasada" : entry.is_table ? entry.name || "Table" : "Order"}`}
      closeOnBackdrop={false}
      onClose={onClose}
      footer={<FormButtons isSaving={isSaving} onClose={onClose} onSave={() => void save()} />}
    >
      <div className='space-y-3'>
          {isOrder && (
            <>
              <Field label='Name'>
                <InputSelect
                  placeholder='Name'
                  className='capitalize'
                  value={form.name}
                  options={nameOptions}
                  allowCreate={false}
                  onValueChange={(name) => change({ name })}
                />
              </Field>
              <Field label='Item'>
                <InputSelect
                  value={form.item}
                  options={itemOptions}
                  allowCreate={false}
                  onValueChange={(item) => {
                    const quantity = form.quantity || "1";
                    change({ item, quantity, amount: computeOrderAmount(inventoryOpts, item, quantity, form.amount) });
                  }}
                />
              </Field>
            </>
          )}

          {entry.is_plasada && (
            <>
              <Field label='Versus'>
                <Input
                  aria-label='Versus'
                  className='capitalize'
                  value={form.remarks}
                  onChange={(event) => change({ remarks: event.target.value })}
                />
              </Field>
              <Field label='Parada'>
                <Input
                  aria-label='Parada'
                  type='number'
                  value={form.parada}
                  onChange={(event) =>
                    change({ parada: event.target.value, amount: computePlasadaAmount(event.target.value) })
                  }
                />
              </Field>
            </>
          )}

          <div className='flex gap-3'>
            {isOrder && (
              <Field label='Quantity'>
                <QuantityStepper
                  value={form.quantity}
                  onChange={(quantity) =>
                    setForm((previous) => ({
                      ...previous,
                      quantity,
                      amount: computeAmountForQuantity(
                        inventoryOpts,
                        previous.item,
                        previous.quantity || "1",
                        quantity,
                        previous.amount,
                      ),
                    }))
                  }
                />
              </Field>
            )}
            <div className='min-w-0 flex-1'>
              <Field label='Amount'>
                <Input
                  aria-label='Amount'
                  type='number'
                  value={form.amount}
                  onChange={(event) => change({ amount: event.target.value })}
                />
              </Field>
            </div>
          </div>

          {!entry.is_plasada && (
            <Field label='Remarks'>
              <Textarea
                aria-label='Remarks'
                value={form.remarks}
                onChange={(event) => change({ remarks: event.target.value })}
              />
            </Field>
          )}

          <FormError>{error}</FormError>
      </div>
    </Modal>
  );
}
