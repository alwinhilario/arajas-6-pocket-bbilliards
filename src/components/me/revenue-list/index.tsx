import React from "react";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import storage, { onStorageChange, updateStorageItem } from "@/lib/localforage";
import { TLockerList, TOtherOrdersOpts, TOutList, TTableOpts } from "../tables/types";
import { Badge } from "@/components/ui/badge";
import { convertCurrency, filterObject, getTotalAmount } from "@/lib/utils";
import { flattenLockerPayments, LOCKER_STORAGE_KEY, type TLockerPaymentRecord } from "@/lib/locker-utils";
import { DAILY_RESET_HOUR, SESSION_CONTEXT } from "@/app/provider";
import dayjs from "dayjs";
import { isEmpty } from "lodash";
import { OTHER_ORDERS, PLASADA_LIST } from "@/app/constants";
import { Button } from "@/components/ui/button";
import { IoWarning } from "react-icons/io5";
import DailyReport from "./details";

const readStorageList = async <T,>(key: string): Promise<T[]> => {
  const value = await storage.getItem<unknown>(key);
  if (value === null || value === undefined) return [];
  if (!Array.isArray(value)) {
    console.error(`Expected local storage key "${key}" to contain a list.`);
    return [];
  }
  return value.filter((item) => item !== null && typeof item === "object") as T[];
};

export default function RevenueList() {
  const [orders, setOrders] = React.useState<TOtherOrdersOpts>([]);
  const [expenses, setExpenses] = React.useState<TOutList>([]);
  const [tableHistory, setTableHistory] = React.useState<TTableOpts>([]);
  const [pendingPayment, setPendingPayment] = React.useState<TOtherOrdersOpts>([]);
  const [plasada, setPlasada] = React.useState<TOutList>([]);
  const [remarks, setRemarks] = React.useState<TOutList>([]);
  const [lockerPayments, setLockerPayments] = React.useState<TLockerPaymentRecord[]>([]);
  const { value } = React.useContext(SESSION_CONTEXT);

  const dateArray = React.useMemo(() => {
    const from = dayjs("July 15, 2026");
    const to = dayjs();
    const arr = [];
    let currentDate = from;

    while (currentDate.isBefore(to) || currentDate.isSame(to, "day")) {
      arr.push({
        dateStringFrom: currentDate.set("hour", DAILY_RESET_HOUR).set("minute", 0).set("second", 0),
        dateStringFrom2: currentDate
          .set("hour", DAILY_RESET_HOUR)
          .set("minute", 0)
          .set("second", 0)
          .format("MMM DD, YYYY hh:mm A"),
        dateStringTo: currentDate
          .add(1, "day")
          .set("hour", DAILY_RESET_HOUR)
          .set("minute", 0)
          .set("second", 0),
        dateStringto2: currentDate
          .add(1, "day")
          .set("hour", DAILY_RESET_HOUR)
          .set("minute", 0)
          .set("second", 0)
          .format("MMM DD, YYYY hh:mm A"),
        raw: currentDate,
      });

      currentDate = currentDate.add(1, "day");
    }
    return arr;
  }, []);

  const dateArrayMemo = React.useMemo(() => {
    return dateArray
      ?.map((item) => ({
        ...item,
        items: {
          remarks: filterObject({
            filterDate: true,
            object: remarks,
            filter_from: dayjs(item?.dateStringFrom),
            filter_to: dayjs(item?.dateStringTo),
            propertyName: "date",
          }),
          orders: filterObject({
            filterDate: true,
            object: orders,
            filter_from: dayjs(item?.dateStringFrom),
            filter_to: dayjs(item?.dateStringTo),
            propertyName: "date",
          }),
          expenses: filterObject({
            filterDate: true,
            object: expenses?.filter((x) => !x?.is_all),
            filter_from: dayjs(item?.dateStringFrom),
            filter_to: dayjs(item?.dateStringTo),
            propertyName: "date",
          }),
          tableHistory: filterObject({
            filterDate: true,
            object: tableHistory?.filter((record) => record.status === "Timed out"),
            filter_from: dayjs(item?.dateStringFrom),
            filter_to: dayjs(item?.dateStringTo),
            propertyName: "in",
          }),
          pendingPayment: filterObject({
            filterDate: true,
            object: pendingPayment.filter((payment) => !payment?.mop || payment.mop.trim().length === 0),
            filter_from: dayjs(item?.dateStringFrom),
            filter_to: dayjs(item?.dateStringTo),
            propertyName: "date",
          }),
          plasada: filterObject({
            filterDate: true,
            object: plasada,
            filter_from: dayjs(item?.dateStringFrom),
            filter_to: dayjs(item?.dateStringTo),
            propertyName: "date",
          }),
          lockerPayments: filterObject({
            filterDate: true,
            object: lockerPayments,
            filter_from: dayjs(item?.dateStringFrom),
            filter_to: dayjs(item?.dateStringTo),
            propertyName: "date",
          }),
        },
      }))
      ?.filter(
        (x) =>
          x?.items?.remarks?.length > 0 ||
          x?.items?.orders?.length > 0 ||
          x?.items?.expenses?.length > 0 ||
          x?.items?.tableHistory?.length > 0 ||
          x?.items?.pendingPayment?.length > 0 ||
          x?.items?.plasada?.length > 0 ||
          x?.items?.lockerPayments?.length > 0,
      )
      ?.sort((a, b) => dayjs(b?.dateStringFrom2).diff(dayjs(a?.dateStringFrom2)));
  }, [dateArray, expenses, lockerPayments, orders, pendingPayment, plasada, remarks, tableHistory]);

  React.useEffect(() => {
    const load = async () => {
      const [orders, expenses, tableHistory, pendingPayment, plasada, remarks, lockers] = await Promise.all([
        readStorageList<TOtherOrdersOpts[number]>("other_orders"),
        readStorageList<TOutList[number]>("out_list"),
        readStorageList<TTableOpts[number]>("all_tables_list"),
        readStorageList<TOtherOrdersOpts[number]>("pending_payment"),
        readStorageList<TOutList[number]>("plasada_list"),
        readStorageList<TOutList[number]>("remarks_list"),
        readStorageList<TLockerList[number]>(LOCKER_STORAGE_KEY),
      ]);

      setRemarks(remarks);
      setOrders(orders);
      setExpenses(expenses?.filter((x) => !x?.is_all));
      setTableHistory(tableHistory);
      setPendingPayment(pendingPayment);
      setPlasada(plasada);
      setLockerPayments(flattenLockerPayments(lockers));
    };

    load();
    return onStorageChange(
      [
        "other_orders",
        "out_list",
        "all_tables_list",
        "pending_payment",
        "plasada_list",
        "remarks_list",
        LOCKER_STORAGE_KEY,
      ],
      () => {
        load();
      },
    );
  }, []);
  const [isOpen, setIsOpen] = React.useState(false);

  const [isViewOpen, setIsViewOpen] = React.useState(false);
  const [currentView, setCurrentView] = React.useState({});
  return (
    <Card className='pt-0'>
      {isOpen && (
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
                Are you sure you want to permanently delete <b>Revenue History?</b>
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
                  await storage.setItem("all_tables_list", []);
                  await updateStorageItem<TOtherOrdersOpts>("pending_payment", () => OTHER_ORDERS, []);
                  await storage.setItem("plasada_list", PLASADA_LIST);
                  setIsOpen(!isOpen);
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
          </Card>
        </div>
      )}

      {isViewOpen && (
        <div
          className='fixed bg-black/90 top-0 left-0 h-screen w-screen flex justify-center items-start cursor-pointer z-50 max-h-screen overflow-scroll pt-60'
          onClick={() => {
            setIsViewOpen((prevState) => !prevState);
          }}
        >
          <Card
            className='p-5 cursor-default'
            onClick={(e) => {
              e.stopPropagation();
            }}
          >
            <div className='text-base pb-5'>
              <DailyReport data={currentView} />
            </div>

            <div className='flex gap-2'>
              <Button
                size={"xl"}
                className={"cursor-pointer flex-1"}
                onClick={async () => {
                  setIsViewOpen(!isViewOpen);
                }}
              >
                Close
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* <div className='flex items-center gap-2 text-lg font-bold p-5 pb-0'>
        <div className='flex-1'>Revenue History </div>
        <div>
          <Button
            variant={"warning"}
            className={"cursor-pointer font-bold"}
            size={"xl"}
            onClick={() => {
              setIsOpen(!isOpen);
            }}
          >
            <IoWarning className='h-5 w-5' />
            <div>Reset</div>
          </Button>
        </div>
      </div> */}

      <div className='max-h-[290px] overflow-y-auto relative'>
        <Table>
          <TableHeader className='bg-gray-100/80'>
            <TableRow>
              <TableHead className='font-bold px-2 text-gray-600'>DATE FROM</TableHead>
              <TableHead className='font-bold px-2 text-gray-600'>DATE TO</TableHead>
              <TableHead className='font-bold px-2 text-gray-600'>TABLE RATES</TableHead>
              <TableHead className='font-bold px-2 text-gray-600'>ORDERS</TableHead>
              <TableHead className='font-bold px-2 text-gray-600'>PLASADA</TableHead>
              <TableHead className='font-bold px-2 text-gray-600'>LOCKER</TableHead>
              <TableHead className='font-bold px-2 text-gray-600'>TOTAL AMOUNT</TableHead>
              <TableHead className='font-bold px-2 text-gray-600'>PENDING PAYMENTS</TableHead>
              <TableHead className='font-bold px-2 text-gray-600'>EXPENSES</TableHead>
              <TableHead className='font-bold px-2 text-gray-600'>TOTAL INCOME</TableHead>
              <TableHead className='font-bold px-2 text-gray-600'></TableHead>
            </TableRow>
          </TableHeader>

          <TableBody>
            {dateArrayMemo?.length > 0 ? (
              dateArrayMemo.map((item, key) => {
                const totalAmount =
                  getTotalAmount(item?.items?.plasada) +
                  getTotalAmount(item?.items?.orders) +
                  getTotalAmount(item?.items?.tableHistory) +
                  getTotalAmount(item?.items?.lockerPayments);

                return (
                  <TableRow key={key}>
                    <TableCell>{item?.dateStringFrom2}</TableCell>
                    <TableCell>{item?.dateStringto2}</TableCell>
                    <TableCell>{convertCurrency(getTotalAmount(item?.items?.tableHistory))}</TableCell>
                    <TableCell>{convertCurrency(getTotalAmount(item?.items?.orders))}</TableCell>
                    <TableCell>{convertCurrency(getTotalAmount(item?.items?.plasada))}</TableCell>
                    <TableCell>{convertCurrency(getTotalAmount(item?.items?.lockerPayments))}</TableCell>
                    <TableCell>{convertCurrency(totalAmount)}</TableCell>
                    <TableCell>{convertCurrency(getTotalAmount(item?.items?.pendingPayment))}</TableCell>
                    <TableCell>{convertCurrency(getTotalAmount(item?.items?.expenses))}</TableCell>
                    <TableCell>
                      {convertCurrency(
                        totalAmount -
                          getTotalAmount(item?.items?.pendingPayment) -
                          getTotalAmount(item?.items?.expenses),
                      )}
                    </TableCell>
                    <TableCell>
                      <Button
                        onClick={() => {
                          setIsViewOpen(!isViewOpen);
                          setCurrentView(item?.items);
                        }}
                        className={"cursor-pointer"}
                      >
                        View Details
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })
            ) : (
              <TableRow>
                <TableCell colSpan={11} className='text-center pt-5 text-gray-400'>
                  No data found...
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </Card>
  );
}
