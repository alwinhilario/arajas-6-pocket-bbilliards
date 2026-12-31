import React from "react";
import dayjs from "dayjs";
import { INVENTORY_OPTS } from "@/app/constants";
import { Input } from "@/components/ui/input";
import storage, { onStorageChange, updateStorageItem } from "@/lib/localforage";
import { parseAmount } from "@/lib/utils";
import { ConfirmModal, Field, FormButtons, FormError, Modal } from "../shared/modal";
import {
  AddButton,
  EmptyState,
  joinDetails,
  RecordList,
  RecordRow,
  SearchInput,
  Section,
} from "../shared/section";
import type { TInventoryData, TInventoryList } from "../tables/types";

const update = (change: (current: TInventoryList) => TInventoryList) =>
  updateStorageItem<TInventoryList>("inventory_list", change, INVENTORY_OPTS);

const FIELDS = [
  { key: "label", label: "Item name" },
  { key: "amount", label: "Price", type: "number" },
  { key: "total_stock", label: "Total stock" },
  { key: "remaining", label: "Remaining" },
  { key: "remarks", label: "Remarks" },
] as const;

function ItemForm({ item, onClose }: { item: TInventoryData | null; onClose: () => void }) {
  const [form, setForm] = React.useState(() => ({
    label: item?.label || "",
    amount: item?.amount || "",
    total_stock: item?.total_stock || "",
    remaining: item?.remaining || "",
    remarks: item?.remarks || "",
  }));
  const [error, setError] = React.useState("");
  const [isSaving, setIsSaving] = React.useState(false);

  const save = async () => {
    if (!form.label.trim()) return setError("Enter the item name.");
    setIsSaving(true);
    try {
      const id = dayjs().format("YYYY/MM/DD HH:mm:ss.SSSS");
      await update((current) =>
        item
          ? current.map((entry) => (entry?.id === item.id ? { ...entry, ...form } : entry))
          : [...current, { ...form, value: id, id }],
      );
      onClose();
    } catch (saveError) {
      console.error("Unable to save the inventory item.", saveError);
      setError("Unable to save. Please try again.");
      setIsSaving(false);
    }
  };

  return (
    <Modal
      size='sm'
      title={item ? "Edit item" : "Add item"}
      closeOnBackdrop={false}
      onClose={onClose}
      footer={<FormButtons isSaving={isSaving} onClose={onClose} onSave={() => void save()} />}
    >
      <div className='space-y-3'>
        {FIELDS.map(({ key, label, ...input }) => (
          <Field key={key} label={label}>
            <Input
              {...input}
              aria-label={label}
              value={form[key]}
              onChange={(event) => setForm((previous) => ({ ...previous, [key]: event.target.value }))}
            />
          </Field>
        ))}
        <FormError>{error}</FormError>
      </div>
    </Modal>
  );
}

export default function InventoryList() {
  const [items, setItems] = React.useState<TInventoryList>([]);
  const [search, setSearch] = React.useState("");
  const [form, setForm] = React.useState<{ item: TInventoryData | null } | null>(null);
  const [deleting, setDeleting] = React.useState<TInventoryData | null>(null);

  React.useEffect(() => {
    const load = async () => setItems((await storage.getItem<TInventoryList>("inventory_list")) || INVENTORY_OPTS);
    void load();
    return onStorageChange("inventory_list", () => void load());
  }, []);

  const query = search.trim().toLowerCase();
  const visible = items.filter((item) => (item.label || "").toLowerCase().includes(query));

  return (
    <Section
      title={`Items (${items.length})`}
      action={
        <>
          <SearchInput label='Search item' value={search} onChange={setSearch} />
          <AddButton label='Add item' onClick={() => setForm({ item: null })} />
        </>
      }
    >
      {visible.length > 0 ? (
        <RecordList>
          {visible.map((item) => (
            <RecordRow
              key={item.id}
              title={item.label || "No name"}
              detail={
                joinDetails(
                  item.total_stock && `Stock ${item.total_stock}`,
                  item.remaining && `Remaining ${item.remaining}`,
                  item.remarks,
                  !parseAmount(item.amount) && "No price set",
                )
              }
              amount={parseAmount(item.amount) || undefined}
              onEdit={() => setForm({ item })}
              onDelete={() => setDeleting(item)}
            />
          ))}
        </RecordList>
      ) : (
        <EmptyState>{query ? "No item matches your search." : "No items yet."}</EmptyState>
      )}

      {form && <ItemForm item={form.item} onClose={() => setForm(null)} />}
      {deleting && (
        <ConfirmModal
          title={`Delete ${deleting.label}?`}
          onConfirm={() => update((current) => current.filter((item) => item?.id !== deleting.id))}
          onClose={() => setDeleting(null)}
        >
          It will no longer be a choice in new orders. This cannot be undone.
        </ConfirmModal>
      )}
    </Section>
  );
}
