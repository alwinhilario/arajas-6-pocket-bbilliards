"use client";

import React from "react";
import dayjs from "dayjs";
import { isEmpty } from "lodash";
import { ArrowLeftRight, CalendarClock, Calculator, LogOut, Pencil, Play, X } from "lucide-react";
import { TABLE_OPTS } from "@/app/constants";
import storage, { updateStorageItem } from "@/lib/localforage";
import {
  calculateTableRate,
  formatPendingRemarksWithMemberName,
  getTableMembershipRewards,
  settleMembershipForPaidTable,
} from "@/lib/membership-rewards";
import { getPaidOrders, withOrderPayments } from "@/lib/order-payments";
import { cn, getTotalAmount, parseAmount, roundToCentavos } from "@/lib/utils";
import { Button } from "../../ui/button";
import { Card } from "../../ui/card";
import { ConfirmModal } from "../shared/modal";
import { peso } from "../shared/section";
import { formatRemaining, getTableStatus, STATUS_CLASSES } from "./table-status";
import TableReserve from "./table-reserve";
import TableSummary from "./table-summary";
import TableTimeout from "./table-timeout";
import TableTransfer from "./table-transfer";
import type { TOtherOrdersOpts, TTableOpts, TTableOptsData } from "./types";

// The border carries the color, with a faint tint of it behind the text.
const CARD_CLASSES = {
  free: "",
  open: "border-3 border-blue-700 bg-blue-50",
  playing: "border-3 border-primary",
  ending: "border-3 border-[#ffc800] bg-[#fff9e0]",
  over: "border-3 border-red-400 bg-red-50",
};

interface IProps {
  data: TTableOptsData;
  tables?: TTableOpts;
  /** Who reserved this table, if anyone. */
  reservedFor?: string;
  setIsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setTables: React.Dispatch<React.SetStateAction<TTableOpts>>;
  setCurrentTable: React.Dispatch<React.SetStateAction<TTableOptsData>>;
}

export default function Table({ data, setIsOpen, setCurrentTable, tables, setTables, reservedFor }: IProps) {
  const [isOpenTimeout, setIsOpenTimeout] = React.useState(false);
  const [isOpenTransfer, setIsOpenTransfer] = React.useState(false);
  const [isOpenReserve, setIsOpenReserve] = React.useState(false);
  const [isCancel, setIsCancel] = React.useState(false);

  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const { status, remainingMs } = getTableStatus(data, now);
  const isInUse = status !== "free";
  const isReserved = !isInUse && Boolean(reservedFor);
  const paidOrdersTotal = getTotalAmount(getPaidOrders(data));
  const isTinted = status === "open" || status === "ending" || status === "over";
  // Buttons in a row are as wide as their names need plus an equal share of the space left, so they all get
  // the same padding. The narrowest cards (iPad in landscape) use slightly smaller text and icons to fit.
  const rowButton =
    "flex-auto cursor-pointer px-1 @max-[17rem]:gap-1 @max-[17rem]:text-[0.8125rem] @max-[17rem]:[&_svg:not([class*='size-'])]:size-3.5";
  const whiteButton = isTinted && "bg-white text-foreground hover:bg-white/90";
  const openEdit = () => {
    setCurrentTable(data);
    setIsOpen(true);
  };

  const calculateOpenTime = async () => {
    const currentTime = dayjs().format("YYYY/MM/DD HH:mm:ss");
    const tableRate = calculateTableRate({
      inValue: data.in,
      outValue: currentTime,
      isHappyHour: data?.is_happy_hour,
      membershipUserId: data?.membership_user_id,
      membershipUserName: data?.membership_user_name,
      rewards: getTableMembershipRewards(data),
    });

    const totalOthers = getTotalAmount(data?.others);

    const newTables = tables?.map((item) => {
      if (item?.value === data?.value) {
        return {
          ...item,
          out: currentTime,
          amount:
            tableRate > 0 || totalOthers > 0
              ? `${(tableRate || 0) + (totalOthers || 0)}`
              : "",
          table_rates: `${tableRate}`,
          id: data?.id || dayjs().format("YYYY/MM/DD HH:mm:ss.SSSS"),
        };
      }

      return item;
    });

    await storage.setItem("tables", newTables);
    setTables(newTables);
  };

  return (
    <>
      {isCancel && (
        <ConfirmModal
          title={`Clear ${data.label}?`}
          confirmLabel='Clear table'
          onClose={() => setIsCancel(false)}
          onConfirm={async () => {
            const res = await storage.getItem<TTableOpts>("all_tables_list");
            await storage.setItem(
              "all_tables_list",
              res?.filter((x) => x?.id !== data?.id),
            );

            const newTables = tables?.map((item) => {
              const myTable = TABLE_OPTS?.find((x) => x?.value === data?.value);

              if (item?.value === data?.value) {
                return myTable;
              }

              return item;
            });

            await storage.setItem("tables", newTables);
            setTables(newTables);
          }}
        >
          The time and orders on this table are deleted and nothing is charged.
          {paidOrdersTotal > 0 && (
            <strong className='mt-2 block text-destructive'>
              {peso(paidOrdersTotal)} was already paid for orders here. It will not be counted in the income.
            </strong>
          )}
        </ConfirmModal>
      )}

      {isOpenTimeout && (
        <TableTimeout
          data={data}
          setIsOpen={setIsOpenTimeout}
          onConfirm={async (dataCb) => {
            const updatedTable = { ...data, ...dataCb };

            if (!data?.out) {
              const currentTime = dayjs().format("YYYY/MM/DD HH:mm:ss");
              const tableRate = calculateTableRate({
                inValue: updatedTable.in,
                outValue: currentTime,
                isHappyHour: updatedTable?.is_happy_hour,
                membershipUserId: updatedTable?.membership_user_id,
                membershipUserName: updatedTable?.membership_user_name,
                rewards: getTableMembershipRewards(updatedTable),
              });

              const totalOthers = getTotalAmount(updatedTable?.others);

              const newTables = tables?.map((item) => {
                if (item?.value === data?.value) {
                  return {
                    ...item,
                    ...dataCb,
                    out: currentTime,
                    amount: tableRate > 0 || totalOthers > 0 ? `${(tableRate || 0) + (totalOthers || 0)}` : "",
                    table_rates: `${tableRate}`,
                    id: data?.id || dayjs().format("YYYY/MM/DD HH:mm:ss.SSSS"),
                  };
                }

                return item;
              });

              await storage.setItem("tables", newTables);
              setIsOpenTimeout(!isOpenTimeout);
              setTables(newTables);
              return;
            }

            const tableId =
              updatedTable?.id || data?.id || dayjs().format("YYYY/MM/DD HH:mm:ss.SSSS");
            const timedOutTable = {
              ...updatedTable,
              ...dataCb,
              id: tableId,
              mop: withOrderPayments(updatedTable),
              status: "Timed out",
              timed_out_at: dayjs().format("MMM DD, YYYY - hh:mm A"),
            };

            const totalDue = parseAmount(timedOutTable?.amount);
            const mopTotalAmount = getTotalAmount(timedOutTable.mop);
            const isPaidAtTimeout = mopTotalAmount >= totalDue;

            let membershipSettled = false;
            if (isPaidAtTimeout && timedOutTable?.membership_user_id && !timedOutTable?.membership_rewards_settled) {
              membershipSettled = await settleMembershipForPaidTable(timedOutTable);
            }

            const allListTable = ((await storage.getItem("all_tables_list")) || []) as TTableOpts;
            const exists = !isEmpty(allListTable?.find((x) => x?.id === tableId));

            await updateStorageItem<TTableOpts>(
              "all_tables_list",
              (currentList) => {
                const list = Array.isArray(currentList) ? currentList : [];
                if (exists) {
                  return list.map((item) => {
                    if (tableId === item?.id) {
                      return {
                        ...item,
                        ...timedOutTable,
                        membership_rewards_settled: membershipSettled || item.membership_rewards_settled,
                        membership_stamps_added: membershipSettled || item.membership_stamps_added,
                      };
                    }

                    return item;
                  });
                }
                return [
                  ...list,
                  {
                    ...timedOutTable,
                    membership_rewards_settled: membershipSettled || timedOutTable.membership_rewards_settled,
                    membership_stamps_added: membershipSettled || timedOutTable.membership_stamps_added,
                  },
                ];
              },
              [],
            );

            if (totalDue > mopTotalAmount) {
              const pendingRemarks = formatPendingRemarksWithMemberName(
                dataCb?.remarks ?? timedOutTable?.remarks,
                timedOutTable?.membership_user_name,
              );
              const pendingTablePayment = {
                ...timedOutTable,
                id: tableId,
                name: timedOutTable?.label,
                value: timedOutTable?.label,
                item: "N/A",
                amount: String(roundToCentavos(totalDue - mopTotalAmount)),
                date: timedOutTable?.out || dayjs().format("YYYY/MM/DD HH:mm:ss"),
                remarks: pendingRemarks,
                mop: "",
                is_table: true,
              };
              await updateStorageItem<TOtherOrdersOpts>(
                "pending_payment",
                (pendingPayments) => [
                  ...pendingPayments.filter((payment) => payment.id !== tableId),
                  pendingTablePayment,
                ],
                [],
              );
            }

            const newTables = tables?.map((item) => {
              const myTable = TABLE_OPTS?.find((x) => x?.value === data?.value);

              if (item?.value === data?.value) {
                return myTable;
              }

              return item;
            });

            await storage.setItem("tables", newTables);
            setTables(newTables);
            setIsOpenTimeout(!isOpenTimeout);
          }}
        />
      )}

      {isOpenTransfer && (
        <TableTransfer
          data={data}
          tables={tables}
          setIsOpen={setIsOpenTransfer}
          onConfirm={async (newTable) => {
            const newTables = tables?.map((item) => {
              const myTable = TABLE_OPTS?.find((x) => x?.value === data?.value);

              if (item?.value === data?.value) {
                return myTable;
              }

              if (item?.value === newTable?.value) {
                return {
                  ...data,
                  label: newTable?.label,
                  value: newTable?.value,
                };
              }

              return item;
            });

            await storage.setItem("tables", newTables);
            setTables(newTables);
            setIsOpenTransfer(!isOpenTransfer);
          }}
        />
      )}

      {isOpenReserve && (
        <TableReserve table={data} reservedFor={reservedFor} onClose={() => setIsOpenReserve(false)} />
      )}

      <Card
        role='region'
        aria-label={data.label}
        className={cn("gap-3 p-4 text-base", CARD_CLASSES[status])}
      >
        <div className='flex items-center gap-2'>
          <h2 className='flex-1 text-xl font-bold'>{data.label}</h2>
          <span
            className={cn(
              "rounded-md border px-2 py-0.5 font-semibold tabular-nums",
              isReserved ? "border-violet-700 bg-violet-700 text-white" : STATUS_CLASSES[status],
            )}
          >
            {isReserved ? "Reserved" : formatRemaining(status, remainingMs)}
          </span>
        </div>

        {isInUse ? (
          <div className='flex-1'>
            <TableSummary data={data} />
          </div>
        ) : (
          <div className='flex min-h-20 flex-1 items-center justify-center rounded-md border border-dashed text-muted-foreground'>
            {isReserved ? (
              <div className='min-w-0 p-2 text-center'>
                Reserved for
                <div className='text-lg font-bold break-words text-foreground'>{reservedFor}</div>
              </div>
            ) : (
              "No time in yet"
            )}
          </div>
        )}

        {isInUse ? (
          <div className='@container space-y-2'>
            {reservedFor && (
              <div className='rounded-md bg-violet-100 px-3 py-1 break-words text-violet-900'>
                Next: <b>{reservedFor}</b>
              </div>
            )}
            <div className={data.is_open_time ? "flex gap-2" : "grid grid-cols-2 gap-2"}>
              {data.is_open_time && (
                <Button
                  size='xl'
                  variant='outline'
                  className={cn(rowButton, whiteButton)}
                  onClick={() => void calculateOpenTime()}
                >
                  <Calculator /> Calculate
                </Button>
              )}
              <Button
                size='xl'
                variant='outline'
                className={cn(data.is_open_time ? rowButton : "cursor-pointer", whiteButton)}
                onClick={openEdit}
              >
                <Pencil /> Edit
              </Button>
              <Button
                size='xl'
                className={cn(data.is_open_time ? rowButton : "cursor-pointer", STATUS_CLASSES[status], "font-semibold")}
                onClick={() => setIsOpenTimeout(true)}
              >
                <LogOut /> Time Out
              </Button>
            </div>
            <div className='flex gap-2'>
              <Button
                size='xl'
                variant='outline'
                className={cn(rowButton, whiteButton)}
                onClick={() => setIsOpenTransfer(true)}
              >
                <ArrowLeftRight /> Transfer
              </Button>
              <Button
                size='xl'
                variant='outline'
                className={cn(rowButton, whiteButton)}
                onClick={() => setIsOpenReserve(true)}
              >
                <CalendarClock /> Reserve
              </Button>
              <Button
                size='xl'
                variant='outline'
                aria-label='Clear'
                className={cn(rowButton, "min-w-[44px]", whiteButton)}
                onClick={() => setIsCancel(true)}
              >
                <X className='size-5' />
              </Button>
            </div>
          </div>
        ) : (
          <div className='flex gap-2 *:flex-1'>
            {isReserved && (
              <Button
                size='xl'
                variant='outline'
                className='cursor-pointer'
                onClick={() => setIsOpenReserve(true)}
              >
                <CalendarClock /> Reserve
              </Button>
            )}
            <Button size='xl' className='cursor-pointer font-semibold' onClick={openEdit}>
              <Play /> Time In
            </Button>
          </div>
        )}
      </Card>
    </>
  );
}
