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

/**
 * Amount after a quantity change. Priced products use unit price x quantity; for a manually
 * entered amount the per-piece amount is kept, so 1 pc at 50 becomes 2 pcs at 100.
 */
export function computeAmountForQuantity(
  inventoryOpts: TInventoryList,
  itemValue: string,
  previousQuantity: string,
  nextQuantity: string,
  amount: string,
): string {
  const previous = Number.parseFloat(previousQuantity) || 1;
  const next = Number.parseFloat(nextQuantity) || 1;
  const current = Number.parseFloat(amount);
  const scaled =
    Number.isFinite(current) && current > 0 ? String(Math.round((current / previous) * next * 100) / 100) : amount;
  return computeOrderAmount(inventoryOpts, itemValue, nextQuantity, scaled);
}

export const capitalizeFirstLetter = (text: string) => (text ? text.charAt(0).toUpperCase() + text.slice(1) : "");
