"use client";

import React from "react";
import dayjs from "dayjs";
import { isEmpty } from "lodash";
import { ArrowLeftRight, Calculator, LogOut, Pencil, Play, X } from "lucide-react";
import { TABLE_OPTS } from "@/app/constants";
import storage, { updateStorageItem } from "@/lib/localforage";
import {
  calculateTableRate,
  formatPendingRemarksWithMemberName,
  getTableMembershipRewards,
  settleMembershipForPaidTable,
} from "@/lib/membership-rewards";
import { cn, getTotalAmount, parseAmount, roundToCentavos } from "@/lib/utils";
import { Button } from "../../ui/button";
import { Card } from "../../ui/card";
import { ConfirmModal } from "../shared/modal";
import { formatRemaining, getTableStatus, STATUS_CLASSES } from "./table-status";
import TableSummary from "./table-summary";
import TableTimeout from "./table-timeout";
import TableTransfer from "./table-transfer";
import type { TOtherOrdersOpts, TTableOpts, TTableOptsData } from "./types";

// On a solid card the muted text and lines turn white too.
const CARD_CLASSES = {
  free: "",
  open: "border-2 border-blue-700 bg-blue-700 font-semibold text-white [--border:rgb(255_255_255/0.6)] [--muted-foreground:white]",
  playing: "border-2 border-primary",
  // Black text here: white cannot be read on yellow.
  ending:
    "border-2 border-[#ffc800] bg-[#ffc800] font-semibold text-black [--border:rgb(0_0_0/0.25)] [--muted-foreground:black]",
  over: "border-2 border-[#cf2324] bg-[#cf2324] font-semibold text-white [--border:rgb(255_255_255/0.6)] [--muted-foreground:white]",
};

interface IProps {
  data: TTableOptsData;
  tables?: TTableOpts;
  setIsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setTables: React.Dispatch<React.SetStateAction<TTableOpts>>;
  setCurrentTable: React.Dispatch<React.SetStateAction<TTableOptsData>>;
}

export default function Table({ data, setIsOpen, setCurrentTable, tables, setTables }: IProps) {
  const [isOpenTimeout, setIsOpenTimeout] = React.useState(false);
  const [isOpenTransfer, setIsOpenTransfer] = React.useState(false);
  const [isCancel, setIsCancel] = React.useState(false);

  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const { status, remainingMs } = getTableStatus(data, now);
  const isInUse = status !== "free";
  const isSolid = status === "open" || status === "ending" || status === "over";
  const whiteButton = isSolid && "bg-white text-foreground hover:bg-white/90";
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
              status: "Timed out",
              timed_out_at: dayjs().format("MMM DD, YYYY - hh:mm A"),
            };

            const totalDue = parseAmount(timedOutTable?.amount);
            const mopTotalAmount = getTotalAmount(dataCb?.mop);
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

      <Card
        role='region'
        aria-label={data.label}
        className={cn("gap-3 p-4 text-base", CARD_CLASSES[status])}
      >
        <div className='flex items-center gap-2'>
          <h2 className='flex-1 text-xl font-bold'>{data.label}</h2>
          <span
            className={cn("rounded-md border px-2 py-0.5 font-semibold tabular-nums", STATUS_CLASSES[status], {
              "border-white bg-white text-foreground": isSolid,
            })}
          >
            {formatRemaining(status, remainingMs)}
          </span>
        </div>

        {isInUse ? (
          <div className='flex-1'>
            <TableSummary data={data} />
          </div>
        ) : (
          <div className='flex min-h-20 flex-1 items-center justify-center rounded-md border border-dashed text-muted-foreground'>
            No time in yet
          </div>
        )}

        {isInUse ? (
          <div
            className={cn(
              "grid gap-2",
              // Open time has a fifth button: three on the first row, two on the second.
              data.is_open_time ? "grid-cols-6 *:col-span-2 *:px-1 *:nth-[n+4]:col-span-3" : "grid-cols-2",
            )}
          >
            {data.is_open_time && (
              <Button
                size='xl'
                variant='outline'
                className={cn("cursor-pointer", whiteButton)}
                onClick={() => void calculateOpenTime()}
              >
                <Calculator /> Calculate
              </Button>
            )}
            <Button size='xl' variant='outline' className={cn("cursor-pointer", whiteButton)} onClick={openEdit}>
              <Pencil /> Edit
            </Button>
            <Button size='xl' className='cursor-pointer font-semibold' onClick={() => setIsOpenTimeout(true)}>
              <LogOut /> Time Out
            </Button>
            <Button size='xl' variant='outline' className={cn("cursor-pointer", whiteButton)} onClick={() => setIsOpenTransfer(true)}>
              <ArrowLeftRight /> Transfer
            </Button>
            <Button
              size='xl'
              variant='destructive'
              className={cn("cursor-pointer border-border", isSolid && "bg-white hover:bg-white/90")}
              onClick={() => setIsCancel(true)}
            >
              <X /> Clear
            </Button>
          </div>
        ) : (
          <Button size='xl' className='w-full cursor-pointer font-semibold' onClick={openEdit}>
            <Play /> Time In
          </Button>
        )}
      </Card>
    </>
  );
}
