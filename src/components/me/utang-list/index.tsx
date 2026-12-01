"use client";

import React from "react";
import dayjs from "dayjs";
import { FaPlus } from "react-icons/fa";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import Payment from "../payment";
import { convertCurrency } from "@/lib/utils";
import storage, { onStorageChange, updateStorageItem } from "@/lib/localforage";
import type { TUtangEntry, TUtangList, TUtangPaymentMethod } from "../tables/types";

const STORAGE_KEY = "utang_list";

const toDateInput = (date: string) => {
  const parsedDate = dayjs(date);
  return parsedDate.isValid() ? parsedDate.format("YYYY-MM-DDTHH:mm") : "";
};

const sumUtangAmount = (entries: TUtangList, usePaidAmount = false) =>
  entries.reduce(
    (sum, item) => sum + (Number.parseFloat((usePaidAmount ? item.paidAmount : undefined) ?? item.amount) || 0),
    0,
  );

type UtangTableProps = {
  entries: TUtangList;
  showPaidAt?: boolean;
  emptyMessage: string;
  onUpdate: (id: string, changes: Partial<TUtangEntry>) => void;
  onMarkAsPaid: (item: TUtangEntry, method: string) => Promise<void>;
  onRemove: (id: string) => void;
};

function UtangTable({
  entries,
  showPaidAt = false,
  emptyMessage,
  onUpdate,
  onMarkAsPaid,
  onRemove,
}: UtangTableProps) {
  return (
    <div className='overflow-x-auto'>
      <Table>
        <TableHeader>
          <TableRow className='font-bold px-2 text-gray-600'>
            <TableHead className='font-bold px-2 bg-gray-100'>Name</TableHead>
            <TableHead className='font-bold px-2 bg-gray-100'>Amount</TableHead>
            <TableHead className='font-bold px-2 bg-gray-100'>Remarks</TableHead>
            <TableHead className='font-bold px-2 bg-gray-100'>Date &amp; time</TableHead>
            {showPaidAt && <TableHead className='font-bold px-2 bg-gray-100'>Paid at</TableHead>}
            <TableHead className='font-bold px-2 bg-gray-100'>MOP</TableHead>
            <TableHead className='font-bold px-2 bg-gray-100'></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {entries.map((item) => (
            <TableRow key={item.id}>
              <TableCell>
                <Input
                  aria-label='Utang name'
                  value={item.name}
                  onChange={(event) => onUpdate(item.id, { name: event.target.value })}
                />
              </TableCell>
              <TableCell>
                <Input
                  aria-label='Utang amount'
                  className='min-w-28 text-right'
                  type='number'
                  min='0'
                  value={item.amount}
                  onChange={(event) => onUpdate(item.id, { amount: event.target.value })}
                  disabled={Boolean(item.paidAt)}
                />
              </TableCell>
              <TableCell>
                <Input
                  aria-label='Utang remarks'
                  value={item.remarks}
                  onChange={(event) => onUpdate(item.id, { remarks: event.target.value })}
                />
              </TableCell>
              <TableCell>
                <Input
                  aria-label='Utang date and time'
                  className='min-w-56'
                  type='datetime-local'
                  value={toDateInput(item.date)}
                  disabled
                />
              </TableCell>
              {showPaidAt && (
                <TableCell>
                  <Input
                    aria-label='Utang paid at'
                    className='min-w-56'
                    type='datetime-local'
                    value={item.paidAt ? toDateInput(item.paidAt) : ""}
                    disabled
                  />
                </TableCell>
              )}
              <TableCell>
                <div className='flex items-center gap-2'>
                  <Payment
                    className=''
                    mop={item.mop?.toLowerCase() || ""}
                    portal
                    onPayClick={(method) => void onMarkAsPaid(item, method)}
                  />
                </div>
              </TableCell>
              <TableCell>
                <Button variant='destructive' onClick={() => onRemove(item.id)}>
                  Remove
                </Button>
              </TableCell>
            </TableRow>
          ))}
          {entries.length === 0 && (
            <TableRow>
              <TableCell colSpan={showPaidAt ? 7 : 6} className='py-8 text-center text-muted-foreground'>
                {emptyMessage}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}

export default function UtangList() {
  const [items, setItems] = React.useState<TUtangList>([]);
  const [isAdding, setIsAdding] = React.useState(false);
  const [newItem, setNewItem] = React.useState({ name: "", amount: "", date: "", remarks: "" });

  React.useEffect(() => {
    const load = async () => {
      setItems((await storage.getItem<TUtangList>(STORAGE_KEY)) || []);
    };
    void load();
    return onStorageChange(STORAGE_KEY, (key, value) => {
      if (Array.isArray(value)) setItems(value as TUtangList);
      else void load();
    });
  }, []);

  const saveUpdate = async (update: (current: TUtangList) => TUtangList) => {
    const updatedItems = await updateStorageItem<TUtangList>(STORAGE_KEY, update, []);
    setItems(updatedItems);
  };

  const addItem = async () => {
    if (
      !newItem.name.trim() ||
      !newItem.amount.trim() ||
      !Number.isFinite(Number(newItem.amount)) ||
      Number(newItem.amount) <= 0
    )
      return;

    const item: TUtangEntry = {
      ...newItem,
      id: dayjs().format("YYYY/MM/DD HH:mm:ss.SSS"),
      date: dayjs().format("YYYY/MM/DD hh:mm A"),
    };
    await saveUpdate((current) => [...current, item]);
    setNewItem({ name: "", amount: "", date: "", remarks: "" });
    setIsAdding(false);
  };

  const updateItem = (id: string, changes: Partial<TUtangEntry>) => {
    void saveUpdate((current) => current.map((item) => (item.id === id ? { ...item, ...changes } : item)));
  };

  const removeItem = (id: string) => {
    void saveUpdate((current) => current.filter((item) => item.id !== id));
  };

  const markAsPaid = async (item: TUtangEntry, method: string) => {
    if (!method) {
      await saveUpdate((current) =>
        current.map((currentItem) =>
          currentItem.id === item.id
            ? { ...currentItem, mop: undefined, paidAt: undefined, paidAmount: undefined }
            : currentItem,
        ),
      );
      return;
    }

    const mop: TUtangPaymentMethod | null =
      method === "Cash" || method === "cash"
        ? "Cash"
        : method === "Maya" || method === "maya"
          ? "Maya"
          : method === "GCash" || method === "gcash"
            ? "GCash"
            : null;
    if (!mop) return;

    await saveUpdate((current) =>
      current.map((currentItem) =>
        currentItem.id === item.id
          ? currentItem.paidAt
            ? { ...currentItem, mop }
            : { ...currentItem, mop, paidAt: dayjs().toISOString(), paidAmount: currentItem.amount }
          : currentItem,
      ),
    );
  };

  const pendingItems = React.useMemo(() => items.filter((item) => !item.paidAt), [items]);
  const paidItems = React.useMemo(
    () =>
      items
        .filter((item) => Boolean(item.paidAt))
        .sort((first, second) => dayjs(second.paidAt).valueOf() - dayjs(first.paidAt).valueOf()),
    [items],
  );

  const pendingTotal = sumUtangAmount(pendingItems);
  const paidTotal = sumUtangAmount(paidItems, true);
  const canAdd =
    newItem.name.trim().length > 0 &&
    newItem.amount.trim().length > 0 &&
    Number.isFinite(Number(newItem.amount)) &&
    Number(newItem.amount) > 0;

  return (
    <div className='space-y-5'>
      {isAdding && (
        <div
          className='fixed inset-0 z-50 flex h-screen w-screen items-start justify-center overflow-y-auto bg-black/90 px-4 pt-24 sm:pt-60'
          onClick={() => setIsAdding(false)}
        >
          <Card className='w-full max-w-105 cursor-default p-5' onClick={(event) => event.stopPropagation()}>
            <div className='space-y-3'>
              <div className='text-2xl font-bold'>Add Utang</div>
              <div className='space-y-1'>
                <div className='font-semibold'>Name</div>
                <Input
                  required
                  placeholder='Name'
                  value={newItem.name}
                  onChange={(event) => setNewItem((item) => ({ ...item, name: event.target.value }))}
                />
              </div>
              <div className='space-y-1'>
                <div className='font-semibold'>Amount</div>
                <Input
                  required
                  placeholder='Amount'
                  type='number'
                  min='0'
                  value={newItem.amount}
                  onChange={(event) => setNewItem((item) => ({ ...item, amount: event.target.value }))}
                />
              </div>
              <div className='space-y-1'>
                <div className='font-semibold'>Remarks</div>
                <Input
                  placeholder='Remarks'
                  value={newItem.remarks}
                  onChange={(event) => setNewItem((item) => ({ ...item, remarks: event.target.value }))}
                />
              </div>
              <div className='flex gap-2 pt-3'>
                <Button size='xl' className='flex-1' disabled={!canAdd} onClick={() => void addItem()}>
                  Confirm
                </Button>
                <Button size='xl' className='flex-1' variant='outline' onClick={() => setIsAdding(false)}>
                  Cancel
                </Button>
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* Card 1: Pending Utang */}
      <Card className='space-y-4 p-5'>
        <div className='flex items-center justify-between gap-3'>
          <div>
            <h2 className='text-lg font-bold'>Pending Utang ({pendingItems.length})</h2>
          </div>
          <Button
            size='xl'
            onClick={() => {
              setNewItem({ name: "", amount: "", date: "", remarks: "" });
              setIsAdding(true);
            }}
          >
            <FaPlus className='h-4 w-4' />
            Add
          </Button>
        </div>

        <UtangTable
          entries={pendingItems}
          emptyMessage='No pending utang entries found.'
          onUpdate={updateItem}
          onMarkAsPaid={markAsPaid}
          onRemove={removeItem}
        />

        <div className='font-bold text-blue-500 text-xl'>
          Total Pending Utang: -{convertCurrency(pendingTotal, false)}
        </div>
      </Card>

      {/* Card 2: Paid Utang */}
      <Card className='space-y-4 p-5'>
        <div className='flex items-center justify-between gap-3'>
          <h2 className='text-lg font-bold text-green-700'>Paid Utang ({paidItems.length})</h2>
        </div>

        <UtangTable
          entries={paidItems}
          showPaidAt
          emptyMessage='No paid utang entries found.'
          onUpdate={updateItem}
          onMarkAsPaid={markAsPaid}
          onRemove={removeItem}
        />

        <div className='font-bold text-green-600 text-xl'>
          Total Paid Utang: +{convertCurrency(paidTotal, false)}
        </div>
      </Card>
    </div>
  );
}
