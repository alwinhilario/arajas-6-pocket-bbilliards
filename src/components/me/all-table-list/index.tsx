import React from "react";
import storage, { onStorageChange } from "@/lib/localforage";
import { TTableOpts, TTableOptsData } from "../tables/types";
import { filterObject, getTotalAmount, parseAmount } from "@/lib/utils";
import { saveTimedOutTable } from "@/lib/table-pending";
import { SESSION_CONTEXT } from "@/app/provider";
import dayjs from "dayjs";
import { EmptyState, RecordList, RecordRow, Section } from "../shared/section";
import { describeTable } from "../tables/table-summary";
import TableEdit from "../tables/table-edit";

export default function AllTableList() {
  const [tables, setTables] = React.useState<TTableOpts>([]);
  const [editing, setEditing] = React.useState<TTableOptsData | null>(null);

  React.useEffect(() => {
    const load = async () => {
      const data = ((await storage.getItem("all_tables_list")) || []) as TTableOpts;
      setTables(
        data
          ?.filter((x) => x?.timed_out_at)
          ?.sort((a, b) => dayjs(a?.timed_out_at).diff(dayjs(b?.timed_out_at))),
      );
    };

    load();
    return onStorageChange("all_tables_list", () => {
      load();
    });
  }, []);

  const { value } = React.useContext(SESSION_CONTEXT);
  const filtered = filterObject({
    object: tables,
    filter_from: value?.date?.date_from,
    filter_to: value?.date?.date_to,
    propertyName: "in",
    filterDate: true,
  });

  return (
    <Section
      title='Finished tables today'
      description='Tables that were timed out since 11 AM.'
      total={getTotalAmount(filtered)}
    >
      {filtered.length > 0 ? (
        <RecordList>
          {filtered.map((table) => (
            <RecordRow
              key={table.id}
              title={table.label}
              detail={describeTable(table)}
              amount={parseAmount(table.amount)}
              onEdit={() => setEditing(table)}
            />
          ))}
        </RecordList>
      ) : (
        <EmptyState>No finished tables yet today.</EmptyState>
      )}

      {editing && (
        <TableEdit
          setIsOpen={() => setEditing(null)}
          currentTable={editing}
          withPayment
          onConfirm={async (changes) => {
            await saveTimedOutTable(editing, changes);
            setEditing(null);
          }}
        />
      )}
    </Section>
  );
}
