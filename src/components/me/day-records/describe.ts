import dayjs from "dayjs";
import { parseAmount } from "@/lib/utils";
import { joinDetails } from "../shared/section";
import type { TInventoryList, TOtherOrdersOptsData, TOutList } from "../tables/types";

export type RecordKind = "order" | "plasada" | "expense" | "remark";
export type Entry = TOutList[number];

export const getItemLabel = (item: string, inventory: TInventoryList) =>
  inventory.find((option) => option.value === item)?.label || item;

export const getTime = (date?: string) => (date && dayjs(date).isValid() ? dayjs(date).format("h:mm A") : "--");

export const describeOrder = (order: TOtherOrdersOptsData, inventory: TInventoryList) => {
  const item = getItemLabel(order.item, inventory);
  const itemText = item && `${item}${Number(order.quantity) > 1 ? ` x${order.quantity}` : ""}`;
  return {
    title: order.name || itemText || "Order",
    detail: joinDetails(order.name && itemText, order.remarks),
    amount: parseAmount(order.amount),
  };
};

export const describeEntry = (kind: Exclude<RecordKind, "order">, entry: Entry) => {
  if (kind === "plasada") {
    return {
      title: entry.remarks || "Plasada",
      detail: entry.label ? `Parada ${entry.label}` : "",
      amount: parseAmount(entry.amount),
    };
  }
  return {
    title: entry.label || entry.remarks || "No description",
    detail: entry.label ? entry.remarks : "",
    amount: kind === "remark" ? undefined : parseAmount(entry.amount),
  };
};
