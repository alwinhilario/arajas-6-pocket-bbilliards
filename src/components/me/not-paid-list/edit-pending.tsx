import React from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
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
    <div
      className='fixed bg-black/90 top-0 left-0 h-screen w-screen flex justify-center items-start cursor-pointer z-50 pt-20 overflow-auto'
      onClick={onClose}
    >
      <Card
        role='dialog'
        aria-modal='true'
        aria-label='Edit pending payment'
        className='p-5 cursor-default w-[420px]'
        onClick={(event) => event.stopPropagation()}
      >
        <div className='space-y-3'>
          <div className='text-2xl font-bold'>
            Edit {entry.is_plasada ? "Plasada" : entry.is_table ? entry.name || "Table" : "Order"}
          </div>

          {isOrder && (
            <>
              <div className='space-y-1'>
                <div className='font-semibold'>Name</div>
                <InputSelect
                  placeholder='Name'
                  className='capitalize'
                  value={form.name}
                  options={nameOptions}
                  allowCreate={false}
                  onValueChange={(name) => change({ name })}
                />
              </div>
              <div className='space-y-1'>
                <div className='font-semibold'>Product Name</div>
                <InputSelect
                  value={form.item}
                  options={itemOptions}
                  allowCreate={false}
                  onValueChange={(item) => {
                    const quantity = form.quantity || "1";
                    change({ item, quantity, amount: computeOrderAmount(inventoryOpts, item, quantity, form.amount) });
                  }}
                />
              </div>
              <div className='space-y-1'>
                <div className='font-semibold'>Quantity</div>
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
              </div>
            </>
          )}

          {entry.is_plasada && (
            <>
              <div className='space-y-1'>
                <div className='font-semibold'>Versus</div>
                <Input
                  aria-label='Versus'
                  className='capitalize'
                  value={form.remarks}
                  onChange={(event) => change({ remarks: event.target.value })}
                />
              </div>
              <div className='space-y-1'>
                <div className='font-semibold'>Parada</div>
                <Input
                  aria-label='Parada'
                  type='number'
                  value={form.parada}
                  onChange={(event) =>
                    change({ parada: event.target.value, amount: computePlasadaAmount(event.target.value) })
                  }
                />
              </div>
            </>
          )}

          <div className='space-y-1'>
            <div className='font-semibold'>Amount</div>
            <Input
              aria-label='Amount'
              type='number'
              value={form.amount}
              onChange={(event) => change({ amount: event.target.value })}
            />
          </div>

          {!entry.is_plasada && (
            <div className='space-y-1'>
              <div className='font-semibold'>Remarks</div>
              <Textarea
                aria-label='Remarks'
                value={form.remarks}
                onChange={(event) => change({ remarks: event.target.value })}
              />
            </div>
          )}

          {error && (
            <p role='alert' className='text-sm font-semibold text-red-600'>
              {error}
            </p>
          )}

          <div className='flex gap-2 pt-3'>
            <Button size='xl' className='cursor-pointer flex-1' disabled={isSaving} onClick={() => void save()}>
              Save
            </Button>
            <Button size='xl' variant='outline' className='cursor-pointer flex-1' onClick={onClose}>
              Cancel
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
