import React from "react";
import { Card } from "@/components/ui/card";
import storage, { onStorageChange, updateStorageItem } from "@/lib/localforage";
import {
  TInventoryList,
  TOtherOrdersOpts,
  TOtherOrdersOptsData,
  TPendingPaymentOpts,
  TTableOpts,
  TTableOptsData,
} from "../tables/types";
import { INVENTORY_OPTS } from "@/app/constants";
import dayjs from "dayjs";
import Payment from "../payment";
import { FaTrash } from "react-icons/fa";
import { MdEdit } from "react-icons/md";
import { FaPesoSign } from "react-icons/fa6";
import { Button } from "@/components/ui/button";
import Table from "../tables/table";
import { isEmpty } from "lodash";
import { recordPaidPendingPayments, removePaidPendingPaymentAudit } from "@/lib/pending-payment-audit";
import { syncUnpaidOrdersToPending } from "@/lib/order-pending";
import {
  syncUnpaidPlasadaToPending,
  updatePlasadaPaymentMethod,
} from "@/lib/plasada-pending";
import { saveTimedOutTable } from "@/lib/table-pending";
import { deletePending } from "@/lib/revenue-records";
import EditPending from "./edit-pending";
import TableEdit from "../tables/table-edit";
import {
  formatPendingRemarksWithMemberName,
  settleMembershipForPaidTableIds,
} from "@/lib/membership-rewards";

const parseAmountValue = (amount?: string) => {
  const parsed = Number.parseFloat(amount || "0");
  return Number.isFinite(parsed) ? parsed : 0;
};

const formatPhpAmount = (amount: number) =>
  `PHP ${amount.toLocaleString("en-PH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const isNonEmptyPendingEntry = (
  entry: TOtherOrdersOptsData | null | undefined,
): entry is TOtherOrdersOptsData =>
  Boolean(
    entry && (entry.name || entry.item || entry.amount || entry.date || entry.remarks || entry.is_plasada),
  );

export default function NotPaidList() {
  const [tables, setTables] = React.useState<TOtherOrdersOpts>([]);
  const [allTablesList, setAllTablesList] = React.useState<TTableOpts>([]);
  const [isViewOpen, setIsViewOpen] = React.useState(false);
  const [inventoryOpts, setInventoryOpts] = React.useState<TInventoryList>(INVENTORY_OPTS);
  const [isOpen, setIsOpen] = React.useState(false);

  React.useEffect(() => {
    const load = async () => {
      const data = ((await storage.getItem("pending_payment")) || []) as TOtherOrdersOpts;
      const data1 = ((await storage.getItem("inventory_list")) || INVENTORY_OPTS) as TInventoryList;
      const allTables = ((await storage.getItem("all_tables_list")) || []) as TTableOpts;

      setTables(Array.isArray(data) ? data.filter(isNonEmptyPendingEntry) : []);
      setInventoryOpts(data1);
      setAllTablesList(allTables);
    };

    const syncAndLoad = async () => {
      await Promise.all([syncUnpaidPlasadaToPending(), syncUnpaidOrdersToPending()]);
      await load();
    };

    void syncAndLoad();
    const unsubscribe = onStorageChange(
      ["pending_payment", "inventory_list", "all_tables_list"],
      () => void load(),
    );
    // Changes made in another tab do not send an event here.
    const t = setInterval(() => void syncAndLoad(), 10_000);

    return () => {
      unsubscribe();
      clearInterval(t);
    };
  }, []);

  const totalAmount = tables?.reduce(
    (acc, item) => (!item?.mop || item.mop.length <= 0 ? acc + parseAmountValue(item?.amount) : acc),
    0,
  );

  const plasadaPendingItems = React.useMemo(
    () =>
      tables
        .filter((entry) => Boolean(entry?.is_plasada))
        .sort((a, b) => (a?.date || "").localeCompare(b?.date || "")),
    [tables],
  );

  const plasadaUnpaidTotal = React.useMemo(
    () =>
      plasadaPendingItems.reduce(
        (acc, item) => (!item?.mop || item.mop.length <= 0 ? acc + parseAmountValue(item?.amount) : acc),
        0,
      ),
    [plasadaPendingItems],
  );

  const regularPendingItems = React.useMemo(() => tables.filter((entry) => !entry?.is_plasada), [tables]);

  const myResult = React.useMemo(
    () =>
      Object.values(
        regularPendingItems?.reduce(
          (
            acc,
            {
              item,
              name,
              mop,
              quantity,
              amount,
              date,
              remarks,
              id,
              is_table,
              membership_user_id,
              membership_user_name,
            },
          ) => {
            if (!acc[name]) {
              acc[name] = {
                name,
                total: 0,
                items: [],
                mop,
              };
            }

            acc[name].items.push({
              id,
              name,
              item,
              quantity,
              amount,
              date,
              mop,
              remarks,
              is_table,
              membership_user_id,
              membership_user_name,
            });

            if (!mop || mop?.length <= 0) {
              acc[name].total = (Number(acc[name].total) || 0) + parseAmountValue(amount);
            }

            return acc;
          },
          {} as Record<string, TPendingPaymentOpts[number]>,
        ),
      )
        .sort((a, b) => (a?.name || "")?.localeCompare(b.name))
        .map((group) => ({
          ...group,
          items: group.items.sort((a, b) => {
            return (a.item || "").localeCompare(b.item);
          }),
        })),
    [regularPendingItems],
  );

  const getTable = async (id: string) => {
    const data = ((await storage.getItem("all_tables_list")) || []) as TTableOpts;

    return data?.find((x) => x?.id === id);
  };
  const [currentView, setCurrentView] = React.useState<TTableOptsData | undefined>(undefined);
  const [currentGroupView] = React.useState<TPendingPaymentOpts[number] | undefined>(undefined);
  const [isResetOpen, setIsResetOpen] = React.useState(false);

  const syncSourcePaymentMethod = async (entry: TOtherOrdersOptsData, mop: string) => {
    if (entry.is_plasada) {
      await updatePlasadaPaymentMethod(entry.id, mop);
      return;
    }

    if (entry.is_table) {
      await updateStorageItem<TTableOpts>(
        "all_tables_list",
        (current) =>
          (Array.isArray(current) ? current : []).map((table) => {
            if (table?.id !== entry.id) return table;
            const existingMop = Array.isArray(table.mop)
              ? table.mop.filter(
                  (m) =>
                    m &&
                    m.remarks !== "Pending payment" &&
                    (Boolean(m.label) || Boolean(m.amount)),
                )
              : [];
            const nextMop = mop
              ? [...existingMop, { label: mop, amount: String(entry.amount || ""), remarks: "Pending payment" }]
              : existingMop.length > 0
                ? existingMop
                : [{ label: "", amount: "", remarks: "" }];
            return { ...table, mop: nextMop as TTableOpts[number]["mop"] };
          }),
        [],
      );
      return;
    }

    await updateStorageItem<TOtherOrdersOpts>(
      "other_orders",
      (current) =>
        (Array.isArray(current) ? current : []).map((order) =>
          order?.id === entry.id ? { ...order, mop } : order,
        ),
      [],
    );
  };

  const handlePaymentSelect = async (entry: TOtherOrdersOptsData, type: string) => {
    if (type) {
      await recordPaidPendingPayments([{ ...entry, mop: type }]);
    } else {
      await removePaidPendingPaymentAudit(entry.id);
    }

    await syncSourcePaymentMethod(entry, type);

    await updateStorageItem<TOtherOrdersOpts>(
      "pending_payment",
      (pendingPayments) =>
        pendingPayments.map((payment) => (payment.id === entry.id ? { ...payment, mop: type } : payment)),
      [],
    );

    setTables((prevState) => prevState?.map((xx) => (xx?.id === entry?.id ? { ...xx, mop: type } : xx)));
  };

  const handleRemovePending = async (entry: TOtherOrdersOptsData) => {
    await recordPaidPendingPayments([entry]);

    if (!entry.is_plasada) {
      await settleMembershipForPaidTableIds([entry.id]);
    }
    await syncSourcePaymentMethod(entry, entry.mop);

    const remainingPayments = await updateStorageItem<TOtherOrdersOpts>(
      "pending_payment",
      (pendingPayments) => pendingPayments.filter((payment) => payment.id !== entry.id),
      [],
    );
    setTables(remainingPayments.filter(isNonEmptyPendingEntry));
  };

  const [editing, setEditing] = React.useState<{ entry: TOtherOrdersOptsData; table?: TTableOptsData } | null>(null);
  const [deleting, setDeleting] = React.useState<TOtherOrdersOptsData | null>(null);

  const openEdit = async (entry: TOtherOrdersOptsData) => {
    setEditing({ entry, table: entry.is_table ? await getTable(entry.id) : undefined });
  };

  const handleDelete = async (entry: TOtherOrdersOptsData) => {
    await deletePending(entry);
    setTables((previous) => previous.filter((payment) => payment.id !== entry.id));
    setDeleting(null);
  };

  const renderActions = (entry: TOtherOrdersOptsData) => {
    const isPaid = Boolean(entry.mop && entry.mop.length > 0);

    return (
      <div className='w-80 shrink-0 p-1.5 flex flex-wrap items-center gap-1.5'>
        {(entry.is_table || (entry.name || "").toLowerCase().includes("table")) && (
          <Button
            size='lg'
            className='cursor-pointer'
            onClick={async () => {
              setCurrentView(await getTable(entry.id));
              setIsViewOpen(true);
            }}
          >
            View details
          </Button>
        )}
        {isPaid ? (
          <Button
            variant='destructive'
            size='lg'
            className='cursor-pointer'
            onClick={() => handleRemovePending(entry)}
          >
            <FaTrash className='h-4 w-4' />
            Remove
          </Button>
        ) : (
          <>
            <Button variant='outline' size='lg' className='cursor-pointer' onClick={() => void openEdit(entry)}>
              <MdEdit className='h-4 w-4' />
              Edit
            </Button>
            <Button variant='destructive' size='lg' className='cursor-pointer' onClick={() => setDeleting(entry)}>
              <FaTrash className='h-4 w-4' />
              Delete
            </Button>
          </>
        )}
      </div>
    );
  };

  return (
    <Card className='pt-0'>
      {editing &&
        (editing.table ? (
          <TableEdit
            setIsOpen={() => setEditing(null)}
            currentTable={editing.table}
            withPayment
            withMembership
            onConfirm={async (data) => {
              if (editing.table) await saveTimedOutTable(editing.table, data);
              setEditing(null);
            }}
          />
        ) : (
          <EditPending entry={editing.entry} inventoryOpts={inventoryOpts} onClose={() => setEditing(null)} />
        ))}

      {deleting && (
        <div
          className='fixed bg-black/90 top-0 left-0 h-screen w-screen flex justify-center items-start cursor-pointer z-50 pt-60'
          onClick={() => setDeleting(null)}
        >
          <Card
            role='dialog'
            aria-modal='true'
            aria-label='Delete pending payment'
            className='p-5 cursor-default w-[420px]'
            onClick={(event) => event.stopPropagation()}
          >
            <div className='text-base space-y-2 pb-3'>
              <div>
                Delete the pending <b>{formatPhpAmount(parseAmountValue(deleting.amount))}</b> for{" "}
                <b>{deleting.is_plasada ? `Plasada ${deleting.remarks || ""}`.trim() : deleting.name || "this record"}</b>
                ?
              </div>
              <div className='text-sm text-gray-500'>
                {deleting.is_table
                  ? "The table stays in the history, but this unpaid amount is taken off its total."
                  : `The ${deleting.is_plasada ? "plasada" : "order"} is deleted too, so it no longer counts in revenue.`}{" "}
                This cannot be undone.
              </div>
            </div>
            <div className='flex gap-2'>
              <Button
                size='xl'
                variant='destructive'
                className='cursor-pointer flex-1 font-bold'
                onClick={() => void handleDelete(deleting)}
              >
                Delete
              </Button>
              <Button
                size='xl'
                variant='outline'
                className='cursor-pointer flex-1'
                onClick={() => setDeleting(null)}
              >
                Cancel
              </Button>
            </div>
          </Card>
        </div>
      )}

      {isResetOpen && (
        <div
          className='fixed bg-black/90 top-0 left-0 h-screen w-screen flex justify-center items-start cursor-pointer z-50 pt-60'
          onClick={() => {
            setIsOpen((prevState) => !prevState);
          }}
        >
          <Card
            className='p-5 cursor-default'
            onClick={(e) => {
              e.stopPropagation();
            }}
          >
            <div className='font-black text-orange-400 text-2xl'>Warning:</div>
            <div className='text-base pb-5'>
              <div>
                Are you sure you want to permanently delete <b>Pending Payments?</b>
              </div>
              <div className='text-gray-500'>
                <small>
                  <i>This is only used for early testing.</i>
                </small>
              </div>
            </div>

            <div className='flex gap-2'>
              <Button
                size={"xl"}
                className={"cursor-pointer flex-1"}
                onClick={async () => {
                  await updateStorageItem<TOtherOrdersOpts>("pending_payment", () => [], []);
                  setIsResetOpen(!isResetOpen);
                }}
              >
                Confirm
              </Button>
              <Button
                size={"xl"}
                className={"cursor-pointer flex-1"}
                variant={"outline"}
                onClick={() => {
                  setIsResetOpen(!isResetOpen);
                }}
              >
                Cancel
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* <div className='flex items-center gap-2 text-lg font-bold p-5 pb-0'>
        <div className='flex-1'>Pending Payments</div>
        {myResult?.length > 0 && (
          <div>
            <Button
              variant={"warning"}
              className={"cursor-pointer font-bold"}
              size={"xl"}
              onClick={() => {
                setIsResetOpen(!isResetOpen);
              }}
            >
              <IoWarning className='h-5 w-5' />
              <div>Reset</div>
            </Button>
          </div>
        )}
      </div> */}

      {isOpen && (
        <div
          className='fixed bg-black/90 top-0 left-0 h-screen w-screen flex justify-center items-start cursor-pointer z-50 pt-60'
          onClick={() => {
            setIsOpen((prevState) => !prevState);
          }}
        >
          <Card
            className='p-5 cursor-default w-[380px]'
            onClick={(e) => {
              e.stopPropagation();
            }}
          >
            <div className=' pb-4'>
              <div className='text-base'>
                Are you sure you want to clear <b>{currentGroupView?.name}</b>? Remaining balance is{" "}
                <b>{`PHP ${parseInt(String(currentGroupView?.total || "0"))}.00`}</b>
              </div>
              <br />
              <span className='text-gray-400'>
                <i>This will return to Others list, for that specific date.</i>
              </span>
            </div>

            <div className='flex gap-2'>
              <Button
                size='xl'
                className={"cursor-pointer flex-1"}
                onClick={async () => {
                  const itemsToClear = currentGroupView?.items || [];
                  await recordPaidPendingPayments(itemsToClear);
                  await settleMembershipForPaidTableIds(
                    itemsToClear.filter((entry) => Boolean(entry.mop)).map((entry) => entry.id),
                  );
                  let res = (await storage.getItem("other_orders")) as TOtherOrdersOpts;
                  await storage.setItem(
                    "other_orders",
                    (() => {
                      if (
                        res?.length === 1 &&
                        !res?.[0]?.amount &&
                        !res?.[0]?.item &&
                        !res?.[0]?.name &&
                        !res?.[0]?.mop &&
                        !res?.[0]?.date &&
                        !res?.[0]?.remarks
                      ) {
                        return (currentGroupView?.items || [])?.map((x) => ({
                          ...x,
                          name: currentGroupView?.name || "",
                        }));
                      }

                      (currentGroupView?.items || [])?.map((x) => {
                        if (!res?.some((y) => x?.id === y?.id)) {
                          res = [
                            ...res,
                            {
                              ...x,
                              name: currentGroupView?.name || "",
                            },
                          ];
                        }
                      });

                      return res?.map((xxx) => {
                        const exists = (currentGroupView?.items || [])?.find((y) => y?.id === xxx?.id);

                        if (!isEmpty(exists)) {
                          return {
                            ...xxx,
                            ...exists,
                          };
                        }

                        return xxx;
                      });
                    })(),
                  );

                  const clearedIds = new Set((currentGroupView?.items || []).map((item) => item.id));
                  const remainingPayments = await updateStorageItem<TOtherOrdersOpts>(
                    "pending_payment",
                    (pendingPayments) => pendingPayments.filter((payment) => !clearedIds.has(payment.id)),
                    [],
                  );
                  setTables(remainingPayments);

                  setIsOpen(!isOpen);
                }}
              >
                Confirm
              </Button>
              <Button
                size='xl'
                className={"cursor-pointer flex-1"}
                variant={"outline"}
                onClick={() => {
                  setIsOpen((prevState) => !prevState);
                }}
              >
                Cancel
              </Button>
            </div>
          </Card>
        </div>
      )}

      {isViewOpen && currentView && (
        <div
          className='fixed bg-black/90 top-0 left-0 h-screen w-screen flex justify-center items-start cursor-pointer z-50 pt-60'
          onClick={() => {
            setIsViewOpen((prevState) => !prevState);
          }}
        >
          <div
            className='w-96 cursor-default'
            onClick={(e) => {
              e.stopPropagation();
            }}
          >
            <Table data={currentView} isView />
          </div>
        </div>
      )}

      <div className='relative pt-5 space-y-6'>
        {plasadaPendingItems.length > 0 && (
          <div className='px-5 overflow-x-auto'>
            <div className='flex items-center pb-3 min-w-[76rem]'>
              <div className='w-36 shrink-0 font-black p-0.5 px-3.5 text-amber-700'>PLASADA</div>
              <div className='flex-1 min-w-32 font-black p-0.5 px-3 text-gray-600'>VERSUS</div>
              <div className='w-28 shrink-0 font-black p-0.5 px-3 text-gray-600'>PARADA</div>
              <div className='w-28 shrink-0 font-black p-0.5 px-3 text-gray-600'>AMOUNT</div>
              <div className='w-24 shrink-0 font-black p-0.5 px-3 text-gray-600'>STATUS</div>
              <div className='w-32 shrink-0 font-black p-0.5 px-3 text-gray-600'>DATE</div>
              <div className='w-28 shrink-0 font-black p-0.5 px-3 text-gray-600'>MOP</div>
              <div className='w-80 shrink-0 font-black p-0.5 px-3 text-gray-600'>ACTIONS</div>
            </div>

            <div className='border rounded-sm min-w-[76rem] bg-amber-50/20'>
              <div className='flex divide-x divide-amber-200 w-full'>
                <div className='w-36 shrink-0 p-3 px-3.5 font-bold bg-amber-50 text-amber-800 flex items-start gap-1.5'>
                  <FaPesoSign className='h-4 w-4 mt-0.5 shrink-0' />
                  <span>Plasada</span>
                </div>
                <div className='flex-1 min-w-0'>
                  <div className='divide-y divide-amber-200 border-b border-amber-200'>
                    {plasadaPendingItems.map((x) => {
                      const isPaid = Boolean(x?.mop && x.mop.length > 0);
                      const paradaValue = x?.parada || x?.quantity || "";

                      return (
                        <div className='flex items-center divide-x divide-amber-200' key={x.id}>
                          <div className='flex-1 min-w-32 p-2 px-3 capitalize font-medium break-words'>{x?.remarks || "--"}</div>
                          <div className='w-28 shrink-0 p-2 px-3'>{paradaValue || "--"}</div>
                          <div className='w-28 shrink-0 p-2 px-3 font-semibold text-amber-700'>
                            {x?.amount || "--"}
                          </div>
                          <div className='w-24 shrink-0 p-2 px-3'>
                            {isPaid ? (
                              <span className='font-semibold uppercase text-emerald-600'>{x.mop}</span>
                            ) : (
                              <span className='font-semibold text-orange-600'>Unpaid</span>
                            )}
                          </div>
                          <div className='w-32 shrink-0 p-2 px-3 text-gray-500'>
                            {dayjs(x?.date).isValid() ? dayjs(x?.date).format("MMM DD, YYYY hh:mm A") : "--"}
                          </div>
                          <div className='w-28 shrink-0 p-1.5'>
                            <Payment
                              className=''
                              portal
                              mop={x?.mop}
                              onPayClick={(type) => handlePaymentSelect(x, type)}
                            />
                          </div>
                          {renderActions(x)}
                        </div>
                      );
                    })}
                  </div>

                  <div className='flex items-center gap-2 p-1.5 bg-amber-50/40'>
                    <div className='flex gap-2 font-bold flex-1'>
                      <div className='w-28 p-0.5 px-1.5'>Total</div>
                      <div className='p-0.5 px-3.5 text-amber-800'>{formatPhpAmount(plasadaUnpaidTotal)}</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        <br />
        <hr />
        <br />

        {myResult?.length > 0 && (
          <>
            <div className='px-5 overflow-x-auto'>
              <div className='flex items-center pb-5 min-w-[76rem]'>
                <div className='w-36 shrink-0 font-black p-0.5 px-3.5 text-gray-600'>NAME</div>
                <div className='w-44 shrink-0 font-black p-0.5 px-3 text-gray-600'>ITEM</div>
                <div className='w-16 shrink-0 font-black p-0.5 px-3 text-gray-600'>QTY</div>
                <div className='w-28 shrink-0 font-black p-0.5 px-3 text-gray-600'>AMOUNT</div>
                <div className='flex-1 min-w-28 font-black p-0.5 px-3 text-gray-600'>REMARKS</div>
                <div className='w-32 shrink-0 font-black p-0.5 px-3 text-gray-600'>DATE</div>
                <div className='w-28 shrink-0 font-black p-0.5 px-3 text-gray-600'>MOP</div>
              <div className='w-80 shrink-0 font-black p-0.5 px-3 text-gray-600'>ACTIONS</div>
              </div>

              <div className='border divide-y flex flex-col min-w-[76rem]'>
                {myResult?.map((item, key) => {
                  return (
                    <div className='w-full drop-shadow-accent' key={key}>
                      <div className='flex divide-x w-full'>
                        <div className='w-36 shrink-0 p-3 px-3.5 text-lg font-bold break-all'>
                          {item?.name}
                        </div>
                        <div className='flex-1 min-w-0'>
                          <div className='divide-x divide-y border-b '>
                            {item?.items
                              ?.sort((a, b) => (a?.date || "")?.localeCompare(b.date))
                              ?.map((x, key) => (
                                <div className='flex items-center divide-x ' key={key}>
                                  <div className='w-44 shrink-0 p-2 px-3 break-words'>
                                    {(() => {
                                      const exists = !isEmpty(
                                        inventoryOpts?.find((xx) => xx?.value === x?.item),
                                      );

                                      if (x?.item && exists) {
                                        return inventoryOpts?.find((xx) => xx?.value === x?.item)?.label;
                                      } else if (x?.item) {
                                        return x?.item;
                                      }

                                      return "--";
                                    })()}
                                  </div>
                                  <div className='w-16 shrink-0 p-2 px-3'>{x?.quantity || "--"}</div>
                                  <div className='w-28 shrink-0 p-2 px-3'>{x?.amount}</div>
                                  <div className='flex-1 min-w-28 p-2 px-3 break-words'>
                                    {formatPendingRemarksWithMemberName(
                                      x?.remarks,
                                      x?.membership_user_name ||
                                        allTablesList.find((table) => table?.id === x?.id)
                                          ?.membership_user_name,
                                    ) || "--"}
                                  </div>
                                  <div className='w-32 shrink-0 p-2 px-3 text-gray-500'>
                                    {dayjs(x?.date).isValid()
                                      ? dayjs(x?.date)?.format("MMM DD, YYYY hh:mm A")
                                      : "--"}
                                  </div>
                                  <div className='w-28 shrink-0 p-1.5'>
                                    <Payment
                                      className=''
                                      portal
                                      mop={x?.mop}
                                      onPayClick={(type) => handlePaymentSelect(x, type)}
                                    />
                                  </div>
                                  {renderActions(x)}
                                </div>
                              ))}
                          </div>

                          <div className='flex items-center gap-2  p-1.5'>
                            <div className='flex gap-2 text-xl font-bold  flex-1 text-red-600'>
                              <div className='w-28 p-0.5 px-1.5'>Total</div>
                              <div className='p-0.5 px-3.5'>{formatPhpAmount(Number(item?.total) || 0)}</div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {myResult?.length === 0 && plasadaPendingItems.length === 0 && (
          <div className='px-5 py-6 text-center text-gray-400'>No Data found...</div>
        )}
      </div>

      {(myResult?.length > 0 || plasadaPendingItems.length > 0) && (
        <div className='p-5 pt-2 pb-0'>
          <div className='flex flex-col gap-0.5 font-semibold'>
            <div className='w-40'>Total Amount</div>
            <div className='text-green-500 text-2xl font-bold'>
              {totalAmount > 0 ? formatPhpAmount(totalAmount) : "--"}
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}
