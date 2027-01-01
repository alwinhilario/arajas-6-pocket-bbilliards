"use client";

import React from "react";
import TableEdit from "./table-edit";
import Table from "./table";
import { removeReservation, useReservations } from "./table-reserve";
import storage, { onStorageChange } from "@/lib/localforage";
import { TTableOpts, TTableOptsData } from "./types";
import { isEmpty } from "lodash";
import { mergeTableOptions } from "@/app/constants";

export default function Tables() {
  const [isOpen, setIsOpen] = React.useState(false);
  const [tables, setTables] = React.useState<TTableOpts>();
  const reservations = useReservations();
  const [currentTable, setCurrentTable] = React.useState<TTableOptsData>();

  React.useEffect(() => {
    const load = async () => {
      const data = await storage.getItem<TTableOpts>("tables");
      setTables(mergeTableOptions(data));
    };

    load();
    return onStorageChange("tables", () => {
      load();
    });
  }, []);

  return (
    <div>
      {isOpen && (
        <TableEdit
          setIsOpen={setIsOpen}
          currentTable={currentTable}
          onConfirm={async (data) => {
            const newTables = tables?.map((item) => {
              if (item?.value === data?.value) {
                return {
                  ...item,
                  ...data,
                  is_open_time: (() => {
                    if (item?.is_open_time && data?.out) {
                      return false;
                    }

                    return item?.is_open_time || !data?.out;
                  })(),
                };
              }

              return item;
            });

            await storage.setItem("tables", newTables);

            const allListTable = ((await storage.getItem("all_tables_list")) || []) as TTableOpts;
            const x = tables?.find((x) => x?.value === data?.value);

            const exists = !isEmpty(allListTable?.find((x) => x?.id === data?.id));
            await storage.setItem(
              "all_tables_list",
              exists
                ? allListTable?.map((item) => {
                    if (data?.id === item?.id) {
                      return {
                        ...item,
                        ...data,
                        is_open_time: item?.is_open_time || !data?.out,
                      };
                    }

                    return item;
                  })
                : [
                    ...allListTable,
                    {
                      ...x,
                      ...data,
                      is_open_time: !data?.out,
                    },
                  ],
            );
            // A free table was timed in, so whoever reserved it has arrived.
            if (x && !x.in && !x.out) await removeReservation(x.value);
            setTables(newTables);
            setIsOpen(!isOpen);
          }}
        />
      )}

      <div className='grid auto-rows-fr grid-cols-2 gap-4 lg:grid-cols-3'>
        {tables
          ?.filter((item) => item?.value !== "table_7")
          .map((item, key) => (
            <Table
              data={item}
              reservedFor={reservations[item?.value]}
              key={item?.value || key}
              setIsOpen={setIsOpen}
              setCurrentTable={setCurrentTable}
              setTables={setTables}
              tables={tables}
            />
          ))}
      </div>
    </div>
  );
}
