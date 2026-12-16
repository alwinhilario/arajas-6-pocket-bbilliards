import React from "react";
import { Card } from "@/components/ui/card";
import storage, { onStorageChange } from "@/lib/localforage";
import {
  removePlasadaFromPending,
  syncPlasadaItemChange,
  syncUnpaidPlasadaToPending,
} from "@/lib/plasada-pending";
import { TOutList } from "../tables/types";
import { PLASADA_LIST } from "@/app/constants";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import dayjs from "dayjs";
import { FaPlus } from "react-icons/fa";
import { filterObject } from "@/lib/utils";
import { SESSION_CONTEXT } from "@/app/provider";
import { IoWarning } from "react-icons/io5";
import Payment from "../payment";

const computePlasadaAmount = (paradaValue: string) => {
  const trimmed = paradaValue.trim();
  if (!trimmed) return "";
  const parsed = Number.parseFloat(trimmed);
  if (!Number.isFinite(parsed) || parsed <= 0) return "";
  return String(Math.round(parsed * 0.09090909090909 * 100) / 100);
};

export default function PlasadaList() {
  const [otherOrders, setOtherOrders] = React.useState<TOutList>([]);
  const { value } = React.useContext(SESSION_CONTEXT);
  const hasLoadedRef = React.useRef(false);
  const lastSavedRef = React.useRef("");

  React.useEffect(() => {
    const load = async () => {
      await syncUnpaidPlasadaToPending();
      const item = ((await storage.getItem("plasada_list")) || PLASADA_LIST) as TOutList;
      const serialized = JSON.stringify(item);
      hasLoadedRef.current = true;
      if (serialized !== lastSavedRef.current) {
        lastSavedRef.current = serialized;
        setOtherOrders(item);
      }
    };

    load();
    return onStorageChange("plasada_list", () => {
      load();
    });
  }, []);

  const filtered = filterObject({
    object: otherOrders,
    filter_from: value?.date?.date_from,
    filter_to: value?.date?.date_to,
    propertyName: "date",
  });

  const totalAmount = filtered?.reduce((acc, item) => acc + parseInt(item?.amount || "0"), 0);

  React.useEffect(() => {
    if (!hasLoadedRef.current) return;
    if (!Array.isArray(otherOrders) || (otherOrders || [])?.length <= 0) return;

    const serialized = JSON.stringify(otherOrders);
    if (serialized === lastSavedRef.current) return;
    lastSavedRef.current = serialized;

    const update = async () => {
      (await storage.setItem("plasada_list", otherOrders)) as TOutList;
    };
    update();
  }, [JSON.stringify(otherOrders)]);

  const [isResetOpen, setIsResetOpen] = React.useState(false);
  const [isOpen, setIsOpen] = React.useState(false);
  const [state, setState] = React.useState({
    remarks: "",
    label: "",
    amount: "",
    mop: "",
    date: "",
    id: "",
  });

  return (
    <div>
      <Card className='p-5 w-full'>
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
                  Are you sure you want to permanently delete <b>Plasada Daily?</b>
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
                    await storage.setItem("plasada_list", []);
                    setOtherOrders([]);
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

        {isOpen && (
          <div
            className='fixed bg-black/90 top-0 left-0 h-screen w-screen flex justify-center items-start cursor-pointer z-50 pt-60'
            onClick={() => {
              setIsOpen((prevState) => !prevState);
            }}
          >
            <Card
              className='p-5 cursor-default w-[420px]'
              onClick={(e) => {
                e.stopPropagation();
              }}
            >
              <div className='space-y-3'>
                <div className='text-2xl font-bold'>Add Plasada</div>
                <br />

                <div className='space-y-1'>
                  <div className='font-semibold'>Versus</div>
                  <Input
                    placeholder='Versus'
                    className='capitalize'
                    value={state?.remarks}
                    onChange={(v) => {
                      setState((prevState) => ({ ...prevState, remarks: v.target.value }));
                    }}
                  />
                </div>

                <div className='space-y-1'>
                  <div className='font-semibold'>Parada</div>
                  <Input
                    placeholder='Parada'
                    type='number'
                    value={state?.label}
                    onChange={(v) => {
                      const nextParada = v.target.value;
                      setState((prevState) => ({
                        ...prevState,
                        label: nextParada,
                        amount: computePlasadaAmount(nextParada),
                      }));
                    }}
                  />
                </div>
                <div className='space-y-1'>
                  <div className='font-semibold'>Amount (10% of Parada)</div>
                  <Input
                    placeholder='Amount'
                    value={state?.amount}
                    type='number'
                    onChange={(v) => {
                      setState((prevState) => ({ ...prevState, amount: v.target.value }));
                    }}
                  />
                </div>
                <div className='space-y-1'>
                  <div className='font-semibold'>MOP</div>
                  <Payment
                    className='w-full'
                    portal
                    mop={state?.mop || ""}
                    onPayClick={(type) => {
                      setState((prevState) => ({ ...prevState, mop: type }));
                    }}
                  />
                </div>

                <br />

                <div className='flex gap-2 pt-3'>
                  <Button
                    size={"xl"}
                    className={"cursor-pointer flex-1"}
                    onClick={async () => {
                      const newEntry = { ...state };
                      await syncPlasadaItemChange(newEntry);
                      setIsOpen(!isOpen);
                      setOtherOrders((prevState) => [...prevState, newEntry]);
                      setState({
                        remarks: "",
                        label: "",
                        amount: "",
                        mop: "",
                        date: "",
                        id: "",
                      });
                    }}
                  >
                    Confirm
                  </Button>
                  <Button
                    size={"xl"}
                    className={"cursor-pointer flex-1"}
                    variant={"outline"}
                    onClick={() => {
                      setIsOpen(!isOpen);
                    }}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            </Card>
          </div>
        )}

        <div className='flex items-center gap-2 text-lg font-bold'>
          <div className='flex flex-1 gap-3 items-center'>
            <div className='text-lg font-bold'>Plasada Daily </div>
            <Button
              size={"xl"}
              className=' font-bold cursor-pointer py-3'
              onClick={async () => {
                setState((prevState) => ({
                  ...prevState,
                  date: dayjs().format("YYYY/MM/DD hh:mm A"),
                  id: dayjs().format("YYYY/MM/DD HH:mm:ss.SSS"),
                }));

                setIsOpen(!isOpen);
              }}
            >
              <FaPlus className='h-5 w-5' />
              <div>Add</div>
            </Button>
          </div>
          {/* {filtered?.length > 0 && (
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
          )} */}
        </div>

        {filtered?.length > 0 && (
          <>
            <div className='space-y-3'>
              <div className='flex gap-2'>
                <div className='w-60 font-black uppercase text-gray-600'>Versus</div>
                <div className='w-40 font-black uppercase text-gray-600'>Parada</div>
                <div className='w-40 font-black uppercase text-gray-600'>Amount</div>
                <div className='w-48 font-black uppercase text-gray-600'>Date</div>
                <div className='w-24 font-black uppercase text-gray-600'>MOP</div>
              </div>
              <div className='space-y-1'>
                {filtered?.map((item, key) => (
                  <div className='flex gap-2' key={key}>
                    <Input
                      placeholder='Versus'
                      className='w-60 capitalize'
                      value={item?.remarks}
                      onChange={(v) => {
                        const nextRemarks = v.target.value;
                        void syncPlasadaItemChange({ ...item, remarks: nextRemarks });
                        setOtherOrders((prevState) =>
                          prevState?.map((x) => {
                            if (item?.id === x?.id) {
                              return {
                                ...x,
                                remarks: nextRemarks,
                              };
                            }

                            return x;
                          }),
                        );
                      }}
                    />
                    <Input
                      placeholder='Parada'
                      type='number'
                      className='w-40'
                      value={item?.label}
                      onChange={(v) => {
                        const nextParada = v.target.value;
                        const nextAmount = computePlasadaAmount(nextParada);
                        void syncPlasadaItemChange({ ...item, label: nextParada, amount: nextAmount });
                        setOtherOrders((prevState) =>
                          prevState?.map((x) => {
                            if (item?.id === x?.id) {
                              return {
                                ...x,
                                label: nextParada,
                                amount: nextAmount,
                              };
                            }

                            return x;
                          }),
                        );
                      }}
                    />
                    <Input
                      placeholder='Amount'
                      className='w-40'
                      value={item?.amount}
                      type='number'
                      onChange={(v) => {
                        const nextAmount = v.target.value;
                        void syncPlasadaItemChange({ ...item, amount: nextAmount });
                        setOtherOrders((prevState) =>
                          prevState?.map((x) => {
                            if (item?.id === x?.id) {
                              return {
                                ...x,
                                amount: nextAmount,
                              };
                            }

                            return x;
                          }),
                        );
                      }}
                    />

                    <Input placeholder='Date' className='w-48' value={item?.date} disabled />

                    <Payment
                      className=''
                      mop={item?.mop || ""}
                      onPayClick={async (type) => {
                        await syncPlasadaItemChange({ ...item, mop: type });
                        setOtherOrders((prevState) =>
                          prevState?.map((x) => {
                            if (item?.id === x?.id) {
                              return {
                                ...x,
                                mop: type,
                              };
                            }

                            return x;
                          }),
                        );
                      }}
                    />

                    <Button
                      size={"xl"}
                      variant='destructive'
                      className='w-20 font-bold cursor-pointer'
                      onClick={async () => {
                        if (item?.id) {
                          await removePlasadaFromPending(item.id);
                        }
                        const res = ((await storage.getItem("plasada_list")) || []) as TOutList;
                        await storage.setItem(
                          "plasada_list",
                          res?.filter((x) => item?.id !== x?.id),
                        );
                        setOtherOrders((prevState) => prevState?.filter((x) => item?.id !== x?.id));
                      }}
                    >
                      <span>Remove</span>
                    </Button>
                  </div>
                ))}
              </div>
            </div>
            <div className='flex flex-col gap-0.5 font-semibold'>
              <div className='w-40'>Total Plasada</div>
              <div className='text-green-500 text-2xl font-bold'>
                {totalAmount > 0 ? `PHP ${`${totalAmount}`}.00` : "PHP 0.00"}
              </div>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
