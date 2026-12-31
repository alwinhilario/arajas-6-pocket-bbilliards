export type TAggregateData = { date: string };
export type TAggregateList = TAggregateData[];

export type TTableOptsData = {
  id: string;
  label: string;
  value: string;
  in: string;
  out: string;
  hours: string;
  table_rates: string;
  is_happy_hour: boolean;
  status: string;
  diff: {
    hours: number;
    minutes: number;
  };
  remaining_time: string;
  mop: [
    {
      label: string;
      amount: string;
      remarks: string;
    },
  ];
  result: string;
  is_open_time: boolean;
  timed_out_at: string;
  updated_at: string;
  amount: string;
  others: [
    {
      item: string;
      quantity?: string;
      amount: string;
      remarks: string;
      /** How this order was paid, when it was paid before the table is timed out. */
      mop?: string;
    },
  ];
  remarks: string;
  membership_user_id?: string;
  membership_user_name?: string;
  membership_reward?: "discount" | "free_hour";
  membership_rewards?: ("discount" | "free_hour")[];
  membership_stamps_added?: boolean;
  membership_rewards_settled?: boolean;
};

export type TTableOpts = TTableOptsData[];

export type TOtherOrdersOptsData = {
  id: string;
  item: string;
  name: string;
  mop: string;
  quantity?: string;
  amount: string;
  date: string;
  remarks: string;
  is_table?: boolean;
  is_plasada?: boolean;
  parada?: string;
  membership_user_id?: string;
  membership_user_name?: string;
};

export type TOtherOrdersOpts = TOtherOrdersOptsData[];
export type TPaidPendingPayment = TOtherOrdersOptsData & { paidAt: string; settled?: boolean };
export type TPaidPendingPaymentList = TPaidPendingPayment[];
export type TOutList = {
  id?: string;
  label: string;
  date: string;
  amount: string;
  remarks: string;
  mop?: string;
  is_all?: boolean;
}[];

export type TBaleEntry = {
  id: string;
  name: string;
  amount: string;
  date: string;
  remarks: string;
};

export type TBaleList = TBaleEntry[];

export type TUtangPaymentMethod = "Cash" | "Maya" | "GCash";
export type TUtangEntry = TBaleEntry & {
  mop?: TUtangPaymentMethod;
  paidAt?: string;
  paidAmount?: string;
};
export type TUtangList = TUtangEntry[];

export type TMembershipRewardLogEntry = {
  reward: "discount" | "free_hour";
  redeemedAt: string;
  source: "table" | "membership";
  tableLabel?: string;
};

export type TMembershipUser = {
  id: string;
  name: string;
  phone: string;
  stamps: number;
  remainingFreeHours?: number;
  redeemedDiscounts: number;
  redeemedFreeHours: number;
  discountClaimsSinceReset?: number;
  freeHourClaimsSinceReset?: number;
  rewardAuditLog?: TMembershipRewardLogEntry[];
  rewardHistory?: TMembershipRewardLogEntry[];
  createdAt: string;
};
export type TMembershipUserList = TMembershipUser[];

export type TOptions = { id: string; label: string; value: string }[];
export type TInventoryData = {
  id: string;
  label: string;
  value: string;
  amount: string;
  total_stock: string;
  remaining: string;
  remarks: string;
};
export type TInventoryList = TInventoryData[];

export type TPendingPaymentData = {
  name: string;
  mop: string;
  items: TOtherOrdersOpts;
  total: number;
};
export type TPendingPaymentOpts = TPendingPaymentData[];

export type TLockerPaymentMethod = "gcash" | "maya" | "cash";

export type TLockerPayment = {
  id: string;
  months: number;
  amount: string;
  mop: TLockerPaymentMethod;
  paidAt: string;
  coveredFrom: string;
  coveredUntil: string;
  remarks?: string;
};

export type TLockerEntry = {
  id: string;
  userName: string;
  lockerNo: string;
  createdDate: string;
  payments: TLockerPayment[];
  updatedAt?: string;
};

export type TLockerList = TLockerEntry[];
