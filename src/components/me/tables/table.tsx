"use client";

import customParseFormat from "dayjs/plugin/customParseFormat";
import duration from "dayjs/plugin/duration";
import React from "react";
import Image from "next/image";
import { Button } from "../../ui/button";
import { Card } from "../../ui/card";
import clsx from "clsx";
import dayjs from "dayjs";
import { TOtherOrdersOpts, TTableOpts, TTableOptsData } from "./types";
import { TABLE_OPTS } from "@/app/constants";
import { MdEdit } from "react-icons/md";
import { FaCalculator, FaExchangeAlt } from "react-icons/fa";
import TableTimeout from "./table-timeout";
import storage, { updateStorageItem } from "@/lib/localforage";
import TableTransfer from "./table-transfer";
import Payment from "../payment";
import { isEmpty } from "lodash";
import { convertCurrency } from "@/lib/utils";
import { IoClose } from "react-icons/io5";
import { getEffectiveOutTime, getTableDuration } from "./time-utils";
import {
  calculateTableRate,
  formatPendingRemarksWithMemberName,
  getTableMembershipRewards,
  isWithinMemberPromoHours,
  settleMembershipForPaidTable,
} from "@/lib/membership-rewards";

dayjs.extend(duration);
dayjs.extend(customParseFormat);

interface IProps {
  data: TTableOptsData;
  tables?: TTableOpts;
  isView?: boolean;
  setIsOpen?: React.Dispatch<React.SetStateAction<boolean>>;
  setTables?: React.Dispatch<React.SetStateAction<TTableOpts>>;
  setCurrentTable?: React.Dispatch<React.SetStateAction<TTableOptsData>>;
}

export default function Table({
  isView = false,
  data,
  setIsOpen,
  setCurrentTable,
  tables,
  setTables,
}: IProps) {
  const [isOpenTimeout, setIsOpenTimeout] = React.useState(false);
  const [isOpenTransfer, setIsOpenTransfer] = React.useState(false);
  const [isCancel, setIsCancel] = React.useState(false);

  const totalOthers = data?.others?.reduce((acc, item) => acc + parseInt(item?.amount || "0"), 0);

  const currentTime = dayjs();
  const outTime = getEffectiveOutTime(data?.in || "", data?.out || "");
  const diff = outTime.diff(currentTime);
  const d = dayjs.duration(diff);

  // React.useEffect(() => {
  //   setTables((prevState) => {
  //     const y = prevState?.map((x) => {
  //       if (x?.value === "table_4") {
  //         return {
  //           ...x,
  //           // in: dayjs().subtract(1, "hour").format("YYYY/MM/DD HH:mm:ss"),
  //           // out: "",
  //           // table_rates: "",
  //           // amount: "",
  //           // is_open_time: true,
  //         };
  //       }

  //       return x;
  //     });

  //     const ff = async () => {
  //       await storage.setItem("tables", y);
  //     };

  //     ff();

  //     return y;
  //   });
  // }, []);

  const hours = React.useMemo(() => {
    const d = getTableDuration(data?.in || "", data?.out || "");

    let $v = "";

    if (d.hours > 0) {
      $v = `${d.hours} hour${d.hours !== 1 ? "s" : ""}`;

      if (d.minutes !== 0) {
        $v = $v.concat(` and ${d.minutes} minute${d.minutes !== 1 ? "s" : ""}`);
      }
    } else {
      if (d.minutes !== 0) {
        $v = $v.concat(` ${d.minutes} minute${d.minutes !== 1 ? "s" : ""}`);
      }
    }

    return $v;
  }, [data?.in, data?.out]);

  const [remaining, setRemaining] = React.useState("");

  React.useEffect(() => {
    if (!data?.out) {
      setRemaining("");
      return;
    }

    const updateTimer = () => {
      const currentTime = dayjs();
      const outTime = getEffectiveOutTime(data?.in || "", data?.out || "");
      const diff = outTime.diff(currentTime);
      const d = dayjs.duration(diff);

      setRemaining(
        `${String(d.hours()).padStart(2, "0")}:${String(d.minutes()).padStart(2, "0")}:${String(d.seconds()).padStart(2, "0")}`,
      );
    };

    updateTimer();
    const t = setInterval(updateTimer, 1000);

    return () => {
      clearInterval(t);
    };
  }, [data?.out]);

  return (
    <>
      {isCancel && (
        <div
          className='fixed bg-black/90 top-0 left-0 h-screen w-screen flex justify-center items-start cursor-pointer z-50 pt-60'
          onClick={() => {
            setIsCancel((prevState) => !prevState);
          }}
        >
          <Card
            className='p-5 cursor-default'
            onClick={(e) => {
              e.stopPropagation();
            }}
          >
            <div className='text-base pb-5'>
              <div>Are you sure you want to clear this Table?</div>
            </div>

            <div className='flex gap-2'>
              <Button
                size={"xl"}
                className={"cursor-pointer flex-1"}
                onClick={async () => {
                  const res = await storage.getItem("all_tables_list");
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
                  setIsCancel(!isCancel);
                }}
              >
                Confirm
              </Button>
              <Button
                size={"xl"}
                className={"cursor-pointer flex-1"}
                variant={"outline"}
                onClick={() => {
                  setIsCancel(!isCancel);
                }}
              >
                Cancel
              </Button>
            </div>
          </Card>
        </div>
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

              const totalOthers = updatedTable?.others?.reduce(
                (acc, item) => acc + parseInt(item?.amount || "0"),
                0,
              );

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

            const totalDue = Number.parseInt(timedOutTable?.amount || "0", 10) || 0;
            const mopTotalAmount =
              dataCb?.mop?.reduce((acc, item) => acc + (Number.parseInt(item?.amount || "0", 10) || 0), 0) ||
              0;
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
                amount: String(totalDue - mopTotalAmount),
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
        className={clsx("flex flex-col gap-3.5", {
          "bg-yellow-100/60 border-yellow-500 border-2":
            d.hours() <= 0 &&
            d.minutes() < 15 &&
            d.minutes() > 0 &&
            (data?.in || data?.out) &&
            !data?.is_open_time &&
            !isView,
          "bg-red-100/60 border-red-500 border-2":
            d.hours() <= 0 && d.minutes() <= 0 && (data?.in || data?.out) && !data?.is_open_time && !isView,
        })}
      >
        <div className='flex items-center gap-2 p-5 pb-0 py-0'>
          <div className='flex-1 text-2xl font-bold'>{data?.label}</div>

          {!isView && (
            <div className='text-sm'>
              {data?.is_open_time ? (
                <div className='font-bold text-yellow-600'>OPEN TIME</div>
              ) : (
                <>
                  Remaining Time: <span className='font-semibold'>{remaining}</span>
                </>
              )}
            </div>
          )}
        </div>

        {(() => {
          const tableRewards = getTableMembershipRewards(data);
          if (tableRewards.length > 0) {
            return (
              <div className='mx-5 rounded-md border border-amber-400 bg-amber-100 px-3 py-1.5 text-sm font-bold text-amber-900'>
                CLAIMED ·{" "}
                {tableRewards
                  .map((reward) => (reward === "discount" ? "₱50 DISCOUNT" : "FREE 1 HOUR"))
                  .join(" + ")}
                {data.membership_user_name ? ` · ${data.membership_user_name}` : ""}
              </div>
            );
          }
          if (data?.membership_user_id) {
            return (
              <div className='mx-5 rounded-md border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-sm font-bold text-emerald-900'>
                MEMBER · {data.membership_user_name || "Member"}
                {isWithinMemberPromoHours(data.in, data.out) ? " · ₱120/hr" : ""}
              </div>
            );
          }
          return null;
        })()}

        <hr />

        <div className='flex-1 px-5 text-base'>
          <div className='flex gap-2'>
            <div className='w-28'>In</div>
            <div>{data?.in ? dayjs(data?.in).format("hh:mm A") : "--"}</div>
          </div>
          <div className='flex gap-2'>
            <div className='w-28'>Out</div>
            <div>{data?.out ? dayjs(data?.out).format("hh:mm A") : "--"}</div>
          </div>
          <div className='flex gap-2'>
            <div className='w-28'>Hours</div>
            <div>{hours || "--"}</div>
          </div>

          <div className='flex gap-2 '>
            <div className='w-28'>Table Rates</div>
            <div className='font-bold'>
              {parseInt(data?.table_rates) > 0 ? `PHP ${data?.table_rates}.00` : "--"}
            </div>
          </div>
          <div className='flex gap-2 py-5'>
            <div className='w-28'>Others</div>
            <div>
              {totalOthers > 0
                ? data?.others?.map((item, key) => (
                    <div className='flex gap-2 text-xs' key={key}>
                      <div>• </div>
                      <div className='w-[120px] capitalize'>{item?.item}</div>
                      <div className='font-bold'>{convertCurrency(parseInt(item?.amount || "0"), false)}</div>
                    </div>
                  ))
                : "--"}
            </div>
          </div>
          <div className='flex gap-2'>
            <div className='w-28'>Total Others</div>
            <div className='font-bold'>{totalOthers > 0 ? `PHP ${totalOthers}.00` : "--"}</div>
          </div>
          <div className='flex gap-2'>
            <div className='w-28'>MOP</div>
            <div className='capitalize'>
              {data?.mop?.some((x) => x?.amount?.length > 0)
                ? data?.mop?.map((item, key) => (
                    <div key={key}>
                      {item?.label} (PHP {item?.amount}.00)
                    </div>
                  ))
                : "--"}
            </div>
          </div>
          <div className='flex gap-2'>
            <div className='w-28'>Remarks</div>
            <div className=''>{data?.remarks || "--"}</div>
          </div>
        </div>

        <div
          className={clsx("space-y-2.5 p-5 pb-1 pt-0 ", {
            // "!p-0 !-mt-3": !data?.in || !data?.out,
          })}
        >
          <div className='flex items-center justify-between gap-0.5 font-semibold'>
            <div className='w-40'>Total Amount</div>
            <div className='text-green-500 text-2xl font-bold'>
              {parseInt(data?.amount) > 0 ? `PHP ${parseInt(`${data?.amount || "0"}`)}.00` : "--"}
            </div>
          </div>

          {!isView && (
            <div className='flex flex-col'>
              <div className='flex gap-2'>
                <div className='relative flex-1'>
                  <Button
                    size='llg'
                    className={clsx("w-full cursor-pointer font-bold", {})}
                    onClick={() => {
                      setCurrentTable(data);
                      setIsOpen((prevState) => !prevState);
                    }}
                  >
                    {(data?.in || data?.out) && <MdEdit className='h-3 w-3' />}
                    {data?.in || data?.out ? "" : "Time In"}
                  </Button>
                </div>

                {(data?.in || data?.out) && (
                  <>
                    {data?.is_open_time && (
                      <Button
                        size='llg'
                        className={clsx("flex-1 cursor-pointer font-bold", {})}
                        variant={"outline"}
                        onClick={async () => {
                          const currentTime = dayjs().format("YYYY/MM/DD HH:mm:ss");
                          const tableRate = calculateTableRate({
                            inValue: data.in,
                            outValue: currentTime,
                            isHappyHour: data?.is_happy_hour,
                            membershipUserId: data?.membership_user_id,
                            rewards: getTableMembershipRewards(data),
                          });

                          const totalOthers = data?.others?.reduce(
                            (acc, item) => acc + parseInt(item?.amount || "0"),
                            0,
                          );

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
                        }}
                      >
                        <FaCalculator className='h-3 w-3' />
                      </Button>
                    )}

                    <Button
                      size='llg'
                      className={clsx("flex-1 cursor-pointer font-bold", {})}
                      variant={"outline"}
                      onClick={async () => {
                        // if (!data?.out) {

                        //   return;
                        // }

                        setIsOpenTimeout((prevState) => !prevState);
                      }}
                    >
                      <Image
                        src='/logout.png'
                        alt=''
                        width={15}
                        height={15}
                        className='h-[1.110rem] w-[1.110rem] object-contain'
                      />
                    </Button>

                    {/* {!(d.hours() <= 0 && d.minutes() <= 0 && (data?.in || data?.out)) && ( */}
                    <Button
                      size='llg'
                      className={clsx("flex-1 cursor-pointer font-bold", {})}
                      variant={"outline"}
                      onClick={() => {
                        setIsOpenTransfer((prevState) => !prevState);
                      }}
                    >
                      <FaExchangeAlt className='h-3 w-3' />
                    </Button>
                    <Button
                      size='llg'
                      className={clsx("cursor-pointer font-bold !w-14", {})}
                      variant={"destructive"}
                      onClick={() => {
                        setIsCancel((prevState) => !prevState);
                      }}
                    >
                      <IoClose className='!h-5 !w-5' />
                    </Button>
                    {/* )} */}

                    {/* {d.hours() <= 0 && d.minutes() <= 0 && (data?.in || data?.out) && (
                    <Payment
                      mop={data?.mop}
                      onPayClick={async (type) => {
                        const newTables = tables?.map((item) => {
                          if (data?.value === item?.value) {
                            return {
                              ...data,
                              mop: type,
                            };
                          }

                          return item;
                        });

                        await storage.setItem("tables", newTables);
                        setTables(newTables);
                      }}
                      variant='table'
                    />
                  )} */}
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </Card>
    </>
  );
}
