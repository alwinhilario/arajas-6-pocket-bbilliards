import type { TInventoryList } from "../tables/types";

/**
 * Computes the total order amount from the selected inventory item's unit price and quantity.
 * Preserves `fallbackAmount` when the product has no positive unit price configured.
 */
export function computeOrderAmount(
  inventoryOpts: TInventoryList,
  itemValue: string,
  quantityValue: string,
  fallbackAmount: string,
): string {
  const selectedProduct =
    inventoryOpts?.find((opt) => opt?.value === itemValue) ||
    inventoryOpts?.find((opt) => opt?.label === itemValue);

  const unitPrice = Number.parseFloat(selectedProduct?.amount || "");
  if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
    return fallbackAmount;
  }

  const trimmedQty = quantityValue.trim();
  if (!trimmedQty) {
    return "";
  }

  const parsedQty = Number.parseFloat(trimmedQty);
  if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
    return "";
  }

  return String(Math.round(unitPrice * parsedQty * 100) / 100);
}
