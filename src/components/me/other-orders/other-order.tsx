import React from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { InputSelect } from "@/components/ui/input-select";
import { QuantityStepper } from "@/components/ui/quantity-stepper";
import { TInventoryList, TOptions, TOtherOrdersOpts, TOtherOrdersOptsData } from "../tables/types";
import Payment from "../payment";
import dayjs from "dayjs";
import storage from "@/lib/localforage";
import { recordPaidPendingPayments } from "@/lib/pending-payment-audit";
import {
  removeOrderFromPending,
  syncOrderItemChange,
  toPendingOrderEntry,
} from "@/lib/order-pending";
import { computeAmountForQuantity, computeOrderAmount } from "./order-utils";

export function capitalizeFirstLetter(str: string) {
  if (!str) return "";
  return str.charAt(0).toUpperCase() + str.slice(1);
}

export default function OtherOrder({
  setOtherOrders,
  data,
  nameOpts,
  inventoryOpts,
  setNameOpts,
  setInventoryOpts,
}: {
  setOtherOrders: React.Dispatch<React.SetStateAction<TOtherOrdersOpts>>;
  otherOrders: TOtherOrdersOpts;
  data: TOtherOrdersOptsData;
  index: number;
  nameOpts: TOptions;
  inventoryOpts: TInventoryList;
  setNameOpts: React.Dispatch<React.SetStateAction<TOptions>>;
  setInventoryOpts: React.Dispatch<React.SetStateAction<TInventoryList>>;
}) {
  const applyOrderChange = async (changes: Partial<TOtherOrdersOptsData>) => {
    const nextOrder: TOtherOrdersOptsData = {
      ...data,
      ...changes,
      date: data?.date || dayjs().format("YYYY/MM/DD hh:mm A"),
    };

    await syncOrderItemChange(nextOrder, inventoryOpts);

    setOtherOrders((prevState) =>
      prevState?.map((x) => (x?.id === data?.id ? { ...x, ...changes, date: nextOrder.date } : x)),
    );
  };

  return (
    <div className='flex items-center gap-2'>
      <InputSelect
        placeholder='Name'
        className='w-40'
        value={data?.name}
        options={nameOpts}
        disabled={Boolean(data?.mop)}
        onAddClick={async (add) => {
          const v = [
            ...(nameOpts || []),
            {
              id: dayjs().format("YYYY/MM/DD HH:mm:ss.SSSS"),
              label: capitalizeFirstLetter(add),
              value: capitalizeFirstLetter(add),
            },
          ];

          await storage.setItem("name_list", v);
          setNameOpts(v);
        }}
        onValueChange={async (v) => {
          await applyOrderChange({ name: v });
        }}
      />
      <InputSelect
        className='!w-80'
        value={data?.item}
        disabled={Boolean(data?.mop)}
        options={inventoryOpts.map((option) => ({ label: option.label, value: option.value }))}
        onAddClick={async (add) => {
          const v = [
            ...(inventoryOpts || []),
            {
              id: dayjs().format("YYYY/MM/DD HH:mm:ss.SSSS"),
              label: capitalizeFirstLetter(add),
              value: dayjs().format("YYYY/MM/DD HH:mm:ss.SSSS"),
              amount: "",
              total_stock: "",
              remaining: "",
              remarks: "",
            },
          ];

          await storage.setItem("inventory_list", v);
          setInventoryOpts(v);
        }}
        onValueChange={async (v) => {
          const nextQty = data?.quantity || "1";
          await applyOrderChange({
            item: v,
            quantity: nextQty,
            amount: computeOrderAmount(inventoryOpts, v, nextQty, data?.amount || ""),
          });
        }}
      />
      <QuantityStepper
        value={data?.quantity}
        disabled={Boolean(data?.mop)}
        onChange={(quantity) => {
          const nextAmount = computeAmountForQuantity(
            inventoryOpts,
            data?.item || "",
            data?.quantity || "1",
            quantity,
            data?.amount || "",
          );
          void applyOrderChange({ quantity, amount: nextAmount });
        }}
      />
      <Input
        placeholder='Amount'
        className='w-36'
        type='number'
        value={data?.amount}
        disabled={Boolean(data?.mop)}
        onChange={(v) => {
          void applyOrderChange({ amount: v.target.value });
        }}
      />
      <Input
        placeholder='Remarks...'
        className='w-60'
        disabled={Boolean(data?.mop)}
        value={data?.remarks}
        onChange={(v) => {
          void applyOrderChange({ remarks: v.target.value });
        }}
      />
      <Input value={data?.date} placeholder='Date' className='w-48' disabled />

      <Payment
        className=''
        mop={data?.mop}
        onPayClick={async (type) => {
          const nextDate = data?.date || dayjs().format("YYYY/MM/DD hh:mm A");
          const nextOrder: TOtherOrdersOptsData = {
            ...data,
            mop: type,
            date: nextDate,
          };

          if (type) {
            const pendingList = ((await storage.getItem("pending_payment")) || []) as TOtherOrdersOpts;
            const existingPending = pendingList.find((item) => item?.id === data.id);
            if (existingPending) {
              await recordPaidPendingPayments([{ ...existingPending, mop: type }]);
            } else if (!data?.mop) {
              await recordPaidPendingPayments([
                { ...toPendingOrderEntry(nextOrder, inventoryOpts), mop: type },
              ]);
            }
          }

          await syncOrderItemChange(nextOrder, inventoryOpts);

          setOtherOrders((prevState) =>
            prevState?.map((x) => (x?.id === data?.id ? { ...x, mop: type, date: nextDate } : x)),
          );
        }}
      />

      <Button
        variant='destructive'
        size={"xl"}
        className='w-20 font-bold cursor-pointer'
        onClick={async () => {
          await removeOrderFromPending(data?.id);

          const res = ((await storage.getItem("other_orders")) || []) as TOtherOrdersOpts;
          await storage.setItem(
            "other_orders",
            res?.filter((x) => x?.id !== data?.id),
          );
          setOtherOrders((prevState) => prevState?.filter((x) => x?.id !== data?.id));
        }}
      >
        <span>Remove</span>
      </Button>
    </div>
  );
}
