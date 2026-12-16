import { INVENTORY_OPTS } from "@/app/constants";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import storage, { onStorageChange } from "@/lib/localforage";
import type { TLockerPaymentRecord } from "@/lib/locker-utils";
import { convertCurrency } from "@/lib/utils";
import React from "react";
import { TInventoryList } from "../tables/types";

export default function DailyReport({ data }: { data: any }) {
  const orders = Array.isArray(data?.orders) ? data.orders : [];
  const expenses = Array.isArray(data?.expenses) ? data.expenses : [];
  const remarks = Array.isArray(data?.remarks) ? data.remarks : [];
  const plasada = Array.isArray(data?.plasada) ? data.plasada : [];
  const tableHistory = Array.isArray(data?.tableHistory) ? data.tableHistory : [];
  const pendingPayment = Array.isArray(data?.pendingPayment) ? data.pendingPayment : [];
  const lockerPayments: TLockerPaymentRecord[] = Array.isArray(data?.lockerPayments)
    ? data.lockerPayments
    : [];

  const [inventoryList, setInventoryList] = React.useState([]);

  React.useEffect(() => {
    const load = async () => {
      const data = ((await storage.getItem("inventory_list")) || INVENTORY_OPTS) as TInventoryList;
      setInventoryList(data);
    };

    load();
    return onStorageChange("inventory_list", () => {
      load();
    });
  }, []);

  return (
    <div className='space-y-8'>
      {/* Orders */}
      <section className='border rounded p-4 border-black/30'>
        <h2 className='mb-2 text-lg font-semibold'>Orders</h2>

        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Item</TableHead>
              <TableHead>Quantity</TableHead>
              <TableHead>Amount</TableHead>
              <TableHead>MOP</TableHead>
              <TableHead>Remarks</TableHead>
              <TableHead>Date</TableHead>
            </TableRow>
          </TableHeader>

          <TableBody>
            {orders.map((row: any) => {
              const findItem = inventoryList?.find((x) => x?.value === row?.item);

              return (
                <TableRow key={row.id}>
                  <TableCell>{row.name}</TableCell>
                  <TableCell>{findItem?.label || "N/A"}</TableCell>
                  <TableCell>{row.quantity || "-"}</TableCell>
                  <TableCell>₱{row.amount}</TableCell>
                  <TableCell>{row.mop || "-"}</TableCell>
                  <TableCell>{row.remarks || "-"}</TableCell>
                  <TableCell>{row.date}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </section>

      {/* Expenses */}
      <section className='border rounded p-4 border-black/30'>
        <h2 className='mb-2 text-lg font-semibold'>Expenses</h2>

        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Label</TableHead>
              <TableHead>Amount</TableHead>
              <TableHead>Remarks</TableHead>
              <TableHead>Date</TableHead>
            </TableRow>
          </TableHeader>

          <TableBody>
            {expenses.map((row: any) => (
              <TableRow key={row.id}>
                <TableCell>{row.label}</TableCell>
                <TableCell>₱{row.amount}</TableCell>
                <TableCell>{row.remarks || "-"}</TableCell>
                <TableCell>{row.date}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>

      {/* Remarks */}
      <section className='border rounded p-4 border-black/30'>
        <h2 className='mb-2 text-lg font-semibold'>Remarks</h2>

        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Label</TableHead>
              <TableHead>Remarks</TableHead>
              <TableHead>Date</TableHead>
            </TableRow>
          </TableHeader>

          <TableBody>
            {remarks.map((row: any) => (
              <TableRow key={row.id}>
                <TableCell>{row.label}</TableCell>
                <TableCell>{row.remarks}</TableCell>
                <TableCell>{row.date}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>

      {/* Plasada */}
      <section className='border rounded p-4 border-black/30'>
        <h2 className='mb-2 text-lg font-semibold'>Plasada</h2>

        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Label</TableHead>
              <TableHead>Amount</TableHead>
              <TableHead>MOP</TableHead>
              <TableHead>Remarks</TableHead>
              <TableHead>Date</TableHead>
            </TableRow>
          </TableHeader>

          <TableBody>
            {plasada.map((row: any) => (
              <TableRow key={row.id}>
                <TableCell>{row.label || "-"}</TableCell>
                <TableCell>{row.amount || "-"}</TableCell>
                <TableCell className='capitalize'>{row.mop || "-"}</TableCell>
                <TableCell>{row.remarks}</TableCell>
                <TableCell>{row.date}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>

      {/* Table History */}
      <section className='border rounded p-4 border-black/30'>
        <h2 className='mb-2 text-lg font-semibold'>Table History</h2>

        <div className='max-h-[290px] overflow-y-auto relative'>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Table</TableHead>
                <TableHead>Time In</TableHead>
                <TableHead>Time Out</TableHead>
                <TableHead>Hours</TableHead>
                <TableHead>Rate</TableHead>
                <TableHead>MOP</TableHead>
                <TableHead>Others</TableHead>
                <TableHead>Total</TableHead>
                <TableHead>Remarks</TableHead>
              </TableRow>
            </TableHeader>

            <TableBody>
              {tableHistory.map((row: any) => {
                const others = Array.isArray(row.others) ? row.others : [];
                console.log(row.mop);
                return (
                  <TableRow key={row.id}>
                    <TableCell>{row.label}</TableCell>
                    <TableCell>{row.in}</TableCell>
                    <TableCell>{row.out}</TableCell>
                    <TableCell>{row.hours}</TableCell>
                    <TableCell>₱{row.table_rates}</TableCell>
                    <TableCell className='uppercase'>
                      {(() => {
                        return Array.isArray(row.mop)
                          ? row?.mop
                              ?.filter((m: any) => m?.label && m?.amount)
                              ?.map(
                                (m: string) =>
                                  `${m?.label} (${convertCurrency(parseFloat(m?.amount), false)})`,
                              )
                              ?.join(", ") || "-"
                          : "-";
                      })()}
                    </TableCell>

                    <TableCell className='min-w-40'>
                      {others.length ? (
                        <div className='space-y-1'>
                          {others.map((o: any, i: number) => (
                            <div key={i}>
                              {o.item} - ₱{o.amount}
                            </div>
                          ))}
                        </div>
                      ) : (
                        "-"
                      )}
                    </TableCell>

                    <TableCell className='font-medium'>₱{row.amount}</TableCell>

                    <TableCell>{row.remarks || "-"}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </section>

      {/* Locker Payments */}
      <section className='border rounded p-4 border-black/30'>
        <h2 className='mb-2 text-lg font-semibold'>Locker Payments</h2>

        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>User Name</TableHead>
              <TableHead>Locker No.</TableHead>
              <TableHead>Months</TableHead>
              <TableHead>MOP</TableHead>
              <TableHead>Amount</TableHead>
              <TableHead>Remarks</TableHead>
              <TableHead>Date</TableHead>
            </TableRow>
          </TableHeader>

          <TableBody>
            {lockerPayments.map((row) => (
              <TableRow key={row.id}>
                <TableCell>{row.userName}</TableCell>
                <TableCell>#{row.lockerNo}</TableCell>
                <TableCell>{row.months}</TableCell>
                <TableCell className='uppercase'>{row.mop || "-"}</TableCell>
                <TableCell>₱{row.amount}</TableCell>
                <TableCell>{row.remarks || "-"}</TableCell>
                <TableCell>{row.date}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>

      {/* Pending Payments */}
      <section className='border rounded p-4 border-black/30'>
        <h2 className='mb-2 text-lg font-semibold'>Pending Payments</h2>

        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Amount</TableHead>
              <TableHead>Remarks</TableHead>
              <TableHead>Date</TableHead>
            </TableRow>
          </TableHeader>

          <TableBody>
            {pendingPayment.map((row: any) => (
              <TableRow key={row.id} className={row.is_plasada ? "bg-amber-50/70" : undefined}>
                <TableCell className={row.is_plasada ? "font-bold text-amber-800" : undefined}>
                  {row.is_plasada ? "Plasada (Pending)" : row.name}
                </TableCell>
                <TableCell>₱{row.amount}</TableCell>
                <TableCell>
                  {row.is_plasada
                    ? [row.remarks, row.parada ? `Parada: ${row.parada}` : ""].filter(Boolean).join(" • ") ||
                      "-"
                    : row.remarks || "-"}
                </TableCell>
                <TableCell>{row.date}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>
    </div>
  );
}
