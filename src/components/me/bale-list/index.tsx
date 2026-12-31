"use client";

import React from "react";
import dayjs from "dayjs";
import { FaPlus } from "react-icons/fa";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { convertCurrency } from "@/lib/utils";
import storage, { onStorageChange, updateStorageItem } from "@/lib/localforage";
import DayGroups from "../day-groups";
import type { TBaleEntry, TBaleList } from "../tables/types";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const STORAGE_KEY = "bale_list";

export default function BaleList() {
  const [items, setItems] = React.useState<TBaleList>([]);
  const [isAdding, setIsAdding] = React.useState(false);
  const [itemToRemove, setItemToRemove] = React.useState<TBaleEntry | null>(null);
  const [newItem, setNewItem] = React.useState({
    name: "",
    amount: "",
    date: "",
    remarks: "",
  });

  React.useEffect(() => {
    const load = async () => {
      setItems((await storage.getItem<TBaleList>(STORAGE_KEY)) || []);
    };
    void load();
    return onStorageChange(STORAGE_KEY, (key, value) => {
      if (Array.isArray(value)) setItems(value as TBaleList);
      else void load();
    });
  }, []);

  const saveUpdate = async (update: (current: TBaleList) => TBaleList) => {
    const updatedItems = await updateStorageItem<TBaleList>(STORAGE_KEY, update, []);
    setItems(updatedItems);
  };

  const addItem = async () => {
    if (!newItem.name.trim() || !newItem.amount.trim() || Number(newItem.amount) <= 0) return;

    const item: TBaleEntry = {
      ...newItem,
      id: dayjs().format("YYYY/MM/DD HH:mm:ss.SSS"),
      date: dayjs().format("YYYY/MM/DD hh:mm A"),
    };
    await saveUpdate((current) => [...current, item]);
    setNewItem({ name: "", amount: "", date: "", remarks: "" });
    setIsAdding(false);
  };

  const updateItem = (id: string, changes: Partial<TBaleEntry>) => {
    void saveUpdate((current) => current.map((item) => (item.id === id ? { ...item, ...changes } : item)));
  };

  const removeItem = async (id: string) => {
    await saveUpdate((current) => current.filter((item) => item.id !== id));
    setItemToRemove(null);
  };

  const total = items.reduce((sum, item) => sum + (Number.parseFloat(item.amount) || 0), 0);
  const canAdd =
    newItem.name.trim().length > 0 &&
    newItem.amount.trim().length > 0 &&
    Number.isFinite(Number(newItem.amount)) &&
    Number(newItem.amount) > 0;

  return (
    <Card className='space-y-4 p-5'>
      <Dialog
        open={itemToRemove !== null}
        onOpenChange={(open) => {
          if (!open) setItemToRemove(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove Bale entry?</DialogTitle>
            <DialogDescription>
              This will permanently remove {itemToRemove?.name || "this Bale entry"} from the list.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant='outline' onClick={() => setItemToRemove(null)}>
              Cancel
            </Button>
            <Button
              variant='destructive'
              disabled={!itemToRemove}
              onClick={() => {
                if (itemToRemove) void removeItem(itemToRemove.id);
              }}
            >
              Remove
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <div className='flex items-center justify-between gap-3'>
        <h2 className='text-lg font-bold'>Bale / Bali sa Sahod</h2>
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

      {isAdding && (
        <div
          className='fixed inset-0 z-50 flex h-screen w-screen items-start justify-center overflow-y-auto bg-black/90 px-4 pt-24 sm:pt-60'
          onClick={() => setIsAdding(false)}
        >
          <Card className='w-full max-w-105 cursor-default p-5' onClick={(event) => event.stopPropagation()}>
            <div className='space-y-3'>
              <div className='text-2xl font-bold'>Add Bale</div>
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

      {items.length > 0 ? (
        <div className='max-h-[40rem] overflow-y-auto'>
          <DayGroups
            byCutoff
            items={items}
            renderItem={(item) => (
              <>
                <Input
                  placeholder='Name'
                  aria-label='Bale name'
                  value={item.name}
                  onChange={(event) => updateItem(item.id, { name: event.target.value })}
                />
                <Input
                  placeholder='Amount'
                  aria-label='Bale amount'
                  className='w-40 shrink-0'
                  type='number'
                  min='0'
                  value={item.amount}
                  onChange={(event) => updateItem(item.id, { amount: event.target.value })}
                />
                <Input
                  placeholder='Remarks...'
                  aria-label='Bale remarks'
                  value={item.remarks}
                  onChange={(event) => updateItem(item.id, { remarks: event.target.value })}
                />
                <Button
                  size='xl'
                  variant='destructive'
                  className='w-20 font-bold cursor-pointer'
                  onClick={() => setItemToRemove(item)}
                >
                  Remove
                </Button>
              </>
            )}
          />
        </div>
      ) : (
        <div className='py-8 text-center text-muted-foreground'>No bale entries found.</div>
      )}
      <div className='font-bold text-blue-500 text-xl'>Total Bale: -{convertCurrency(total, false)}</div>
    </Card>
  );
}
