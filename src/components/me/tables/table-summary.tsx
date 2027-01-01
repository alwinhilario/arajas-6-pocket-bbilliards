import dayjs from "dayjs";
import { getTableMembershipRewards, hasSpecialMemberRate, isWithinMemberPromoHours } from "@/lib/membership-rewards";
import { getPaidOrders } from "@/lib/order-payments";
import { getTotalAmount, parseAmount, roundToCentavos } from "@/lib/utils";
import { joinDetails, peso } from "../shared/section";
import { formatDuration } from "./time-utils";
import type { TTableOptsData } from "./types";

const time = (value: string) => (value ? dayjs(value).format("h:mm A") : "");

/** "Discount ₱50 used · Name" or "Member · Name", or nothing for a table without a member. */
export const getMemberNote = (table: TTableOptsData) => {
  const rewards = getTableMembershipRewards(table);
  if (rewards.length > 0) {
    const used = rewards.map((reward) => (reward === "discount" ? "₱50 discount" : "Free 1 hour")).join(" + ");
    return `Claimed ${used}${table.membership_user_name ? ` · ${table.membership_user_name}` : ""}`;
  }
  if (!table.membership_user_id) return "";
  const isDiscountedRate =
    hasSpecialMemberRate(table.membership_user_id, table.membership_user_name) ||
    isWithinMemberPromoHours(table.in, table.out);
  return `Member · ${table.membership_user_name || "No name"}${isDiscountedRate ? " · ₱120/hr" : ""}`;
};

/** A finished session in one line. */
export const describeTable = (table: TTableOptsData) => {
  const others = (table.others || []).filter((item) => item?.item || parseAmount(item?.amount) > 0);
  const payments = (Array.isArray(table.mop) ? table.mop : []).filter((item) => parseAmount(item?.amount) > 0);
  return joinDetails(
    [time(table.in), time(table.out)].filter(Boolean).join(" – "),
    formatDuration(table.in, table.out),
    parseAmount(table.table_rates) > 0 && `Rate ${peso(parseAmount(table.table_rates))}`,
    others
      .map((item) => `${item.item || "Other"}${Number(item.quantity) > 1 ? ` x${item.quantity}` : ""} ${peso(parseAmount(item.amount))}`)
      .join(", "),
    payments.map((payment) => `Paid ${peso(parseAmount(payment.amount))} ${payment.label}`).join(", "),
    getMemberNote(table),
    table.remarks,
  );
};

const METHODS: Record<string, string> = { gcash: "GCash", maya: "Maya", cash: "Cash" };

const Line = ({ label, amount }: { label: string; amount: number }) => (
  <div className='flex justify-between gap-3'>
    <span className='min-w-0 break-words'>{label}</span>
    <span className='tabular-nums'>{peso(amount)}</span>
  </div>
);

/** What a table owes and why. Only shows the parts that have something in them. */
export default function TableSummary({ data }: { data: TTableOptsData }) {
  const memberNote = getMemberNote(data);
  const others = (data.others || []).filter((item) => item?.item || parseAmount(item?.amount) > 0);
  const payments = (Array.isArray(data.mop) ? data.mop : []).filter((item) => parseAmount(item?.amount) > 0);
  const duration = formatDuration(data.in, data.out);
  // Once timed out, these payments are part of the table's own payments.
  const paidOrders = data.timed_out_at ? 0 : getTotalAmount(getPaidOrders(data));

  return (
    <div className='space-y-2 text-base'>
      {memberNote && (
        <div className='rounded-md bg-accent px-2.5 py-1 font-semibold text-accent-foreground'>{memberNote}</div>
      )}
      <div>
        <div className='text-lg font-semibold tabular-nums'>
          {data.out ? `${time(data.in)} – ${time(data.out)}` : `Started ${time(data.in)}`}
        </div>
        {duration && <div className='text-muted-foreground'>{duration}</div>}
      </div>
      {parseAmount(data.table_rates) > 0 && <Line label='Table rate' amount={parseAmount(data.table_rates)} />}
      {others.length > 0 && (
        // The tint comes from the text color, so the box works on every card color.
        <div role='group' aria-label='Orders' className='overflow-hidden rounded-md bg-current/8'>
          <div className='flex justify-between gap-3 bg-current/8 px-2.5 py-1 font-bold'>
            <span>Orders</span>
            <span className='tabular-nums'>{peso(getTotalAmount(others))}</span>
          </div>
          <ul className='space-y-0.5 px-2.5 py-1.5 text-sm'>
            {others.map((item, index) => (
              <li key={index} className='flex items-start justify-between gap-3'>
                <span className='min-w-0 break-words'>
                  {item.item || "Other"}
                  {Number(item.quantity) > 1 && <span className='font-bold'> x{item.quantity}</span>}
                  {item.mop && (
                    <span className='ml-1.5 inline-block rounded bg-green-700 px-1.5 text-xs leading-5 font-semibold text-white'>
                      Paid {METHODS[item.mop] || item.mop}
                    </span>
                  )}
                </span>
                <span className='tabular-nums'>{peso(parseAmount(item.amount))}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className='flex items-baseline justify-between border-t pt-2'>
        <span className='font-semibold'>Total</span>
        <span className='text-2xl font-bold tabular-nums'>{peso(parseAmount(data.amount))}</span>
      </div>
      {paidOrders > 0 && (
        <div className='font-semibold'>
          <Line label='Left to pay' amount={Math.max(0, roundToCentavos(parseAmount(data.amount) - paidOrders))} />
        </div>
      )}
      {payments.map((payment, index) => (
        <div key={index} className='text-muted-foreground capitalize'>
          <Line label={`Paid by ${payment.label || "unknown"}`} amount={parseAmount(payment.amount)} />
        </div>
      ))}
      {data.remarks && <p className='break-words text-muted-foreground'>Remarks: {data.remarks}</p>}
    </div>
  );
}
