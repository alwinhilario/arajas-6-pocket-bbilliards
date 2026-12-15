import dayjs from "dayjs";
import type { TTableOpts } from "@/components/me/tables/types";

export const OTHER_ORDERS = [
  {
    id: dayjs().format("YYYY/MM/DD HH:mm:ss.SSSS"),
    item: "",
    name: "",
    mop: "",
    quantity: "",
    amount: "",
    date: "",
    remarks: "",
  },
];

export const OUT_LIST = [
  {
    id: dayjs().format("YYYY/MM/DD HH:mm:ss.SSSS"),
    label: "",
    amount: "",
    date: "",
    remarks: "",
  },
];

export const REMARKS_LIST = [
  {
    id: dayjs().format("YYYY/MM/DD HH:mm:ss.SSSS"),
    label: "",
    date: "",
    remarks: "",
  },
];

export const PLASADA_LIST = [
  {
    id: dayjs().format("YYYY/MM/DD HH:mm:ss.SSSS"),
    label: "",
    amount: "",
    date: "",
    remarks: "",
    mop: "",
  },
];

export const TABLE_OPTS = [
  {
    label: "Table 1",
    value: "table_1",
    in: "",
    out: "",
    hours: "",
    status: "",
    diff: {
      hours: 0,
      minutes: 0,
    },
    remaining_time: "",
    table_rates: "",
    mop: [
      {
        label: "",
        amount: "",
        remarks: "",
      },
    ],
    result: "",
    is_open_time: false,
    amount: "",
    others: [
      {
        item: "",
        amount: "",
        remarks: "",
      },
    ],
    remarks: "",
  },
  {
    label: "Table 2",
    value: "table_2",
    in: "",
    out: "",
    hours: "",
    status: "",
    diff: {
      hours: 0,
      minutes: 0,
    },
    remaining_time: "",
    table_rates: "",
    mop: [
      {
        label: "",
        amount: "",
        remarks: "",
      },
    ],
    result: "",
    is_open_time: false,
    amount: "",
    others: [
      {
        item: "",
        amount: "",
        remarks: "",
      },
    ],
    remarks: "",
  },
  {
    label: "Table 3",
    value: "table_3",
    in: "",
    out: "",
    hours: "",
    status: "",
    diff: {
      hours: 0,
      minutes: 0,
    },
    remaining_time: "",
    table_rates: "",
    mop: [
      {
        label: "",
        amount: "",
        remarks: "",
      },
    ],
    result: "",
    is_open_time: false,
    amount: "",
    others: [
      {
        item: "",
        amount: "",
        remarks: "",
      },
    ],
    remarks: "",
  },
  {
    label: "Table 4",
    value: "table_4",
    in: "",
    out: "",
    hours: "",
    status: "",
    diff: {
      hours: 0,
      minutes: 0,
    },
    remaining_time: "",
    table_rates: "",
    mop: [
      {
        label: "",
        amount: "",
        remarks: "",
      },
    ],
    result: "",
    is_open_time: false,
    amount: "",
    others: [
      {
        item: "",
        amount: "",
        remarks: "",
      },
    ],
    remarks: "",
  },
  {
    label: "Table 5",
    value: "table_5",
    in: "",
    out: "",
    hours: "",
    status: "",
    diff: {
      hours: 0,
      minutes: 0,
    },
    remaining_time: "",
    table_rates: "",
    mop: [
      {
        label: "",
        amount: "",
        remarks: "",
      },
    ],
    result: "",
    is_open_time: false,
    amount: "",
    others: [
      {
        item: "",
        amount: "",
        remarks: "",
      },
    ],
    remarks: "",
  },
  {
    label: "Table 6",
    value: "table_6",
    in: "",
    out: "",
    hours: "",
    status: "",
    diff: {
      hours: 0,
      minutes: 0,
    },
    remaining_time: "",
    table_rates: "",
    mop: [
      {
        label: "",
        amount: "",
        remarks: "",
      },
    ],
    result: "",
    is_open_time: false,
    amount: "",
    others: [
      {
        item: "",
        amount: "",
        remarks: "",
      },
    ],
    remarks: "",
  },
  {
    label: "Table 7",
    value: "table_7",
    in: "",
    out: "",
    hours: "",
    status: "",
    diff: {
      hours: 0,
      minutes: 0,
    },
    remaining_time: "",
    table_rates: "",
    mop: [
      {
        label: "",
        amount: "",
        remarks: "",
      },
    ],
    result: "",
    is_open_time: false,
    amount: "",
    others: [
      {
        item: "",
        amount: "",
        remarks: "",
      },
    ],
    remarks: "",
  },
];

export const mergeTableOptions = (storedTables: TTableOpts | null | undefined): TTableOpts => {
  const savedTables = Array.isArray(storedTables) ? storedTables : [];
  const configuredTables = TABLE_OPTS.map((defaultTable) => {
    const savedTable = savedTables.find((table) => table?.value === defaultTable.value);
    return savedTable ? { ...defaultTable, ...savedTable } : defaultTable;
  });
  const additionalTables = savedTables.filter(
    (table) => !TABLE_OPTS.some((defaultTable) => defaultTable.value === table?.value),
  );

  return [...configuredTables, ...additionalTables];
};

export const INVENTORY_OPTS = [];
export const NAME_OPTS = [];
export const HOURLY_RATE = 150;
export const MID_THRESHOLD_RATE = 9;
