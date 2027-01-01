import dayjs from "dayjs";
import { HOURLY_RATE, MID_THRESHOLD_RATE } from "@/app/constants";
import { getEffectiveOutTime, getTableDuration } from "@/components/me/tables/time-utils";
import type {
  TMembershipRewardLogEntry,
  TMembershipUser,
  TMembershipUserList,
  TTableOpts,
  TTableOptsData,
} from "@/components/me/tables/types";
import { updateStorageItem } from "@/lib/localforage";

export const MEMBERSHIP_USERS_STORAGE_KEY = "membership_users";
export const MEMBERSHIP_DISCOUNT_STAMP_GOAL = 10;
export const MEMBERSHIP_FREE_HOUR_STAMP_GOAL = 15;
export const MEMBER_PROMO_HOURLY_RATE = 120;
export const MEMBER_PROMO_START_HOUR = 9;
export const MEMBER_PROMO_END_HOUR = 15;
export const MEMBERSHIP_DISCOUNT_AMOUNT = 50;
/** Only these members pay the special rate at any time of day. Names must match the Membership list. */
export const SPECIAL_RATE_MEMBER_NAMES = ["jm kulantro", "rigor dimagiba"];
export const SPECIAL_MEMBER_HOURLY_RATE = 120;

export type MembershipReward = "discount" | "free_hour";

const getMemberPromoWindow = (inTime: dayjs.Dayjs) => ({
  promoStart: inTime.startOf("day").hour(MEMBER_PROMO_START_HOUR).minute(0).second(0).millisecond(0),
  promoEnd: inTime.startOf("day").hour(MEMBER_PROMO_END_HOUR).minute(0).second(0).millisecond(0),
});

export const isWithinMemberPromoHours = (inValue?: string, outValue?: string) => {
  if (!inValue) return false;
  const inTime = dayjs(inValue);
  if (!inTime.isValid()) return false;

  const { promoStart, promoEnd } = getMemberPromoWindow(inTime);
  if (outValue) {
    const outTime = getEffectiveOutTime(inValue, outValue);
    if (outTime.isValid()) {
      return inTime.isBefore(promoEnd) && outTime.isAfter(promoStart);
    }
  }

  return !inTime.isBefore(promoStart) && inTime.isBefore(promoEnd);
};

/** Ignores capital letters and extra spaces in the name. */
export const hasSpecialMemberRate = (membershipUserId?: string, memberName?: string) =>
  Boolean(membershipUserId) &&
  SPECIAL_RATE_MEMBER_NAMES.includes((memberName || "").trim().replace(/\s+/g, " ").toLowerCase());

export const getMemberRateLabel = (
  inValue: string | undefined,
  outValue: string | undefined,
  membershipUserId: string | undefined,
  memberName: string | undefined,
) => {
  if (hasSpecialMemberRate(membershipUserId, memberName)) return `₱${SPECIAL_MEMBER_HOURLY_RATE}/hr special rate (all day)`;
  return membershipUserId && isWithinMemberPromoHours(inValue, outValue)
    ? `₱${MEMBER_PROMO_HOURLY_RATE}/hr member rate (9AM–3PM)`
    : `₱${HOURLY_RATE}/hr (₱${MEMBER_PROMO_HOURLY_RATE}/hr during 9AM–3PM)`;
};

export const formatPendingRemarksWithMemberName = (remarks?: string, memberName?: string): string => {
  const trimmedMember = memberName?.trim() || "";
  const trimmedRemarks = remarks?.trim() || "";
  if (!trimmedMember) return trimmedRemarks;
  if (!trimmedRemarks) return trimmedMember;
  const lowerRemarks = trimmedRemarks.toLowerCase();
  const lowerMember = trimmedMember.toLowerCase();
  if (
    lowerRemarks === lowerMember ||
    lowerRemarks.startsWith(`${lowerMember} `) ||
    lowerRemarks.startsWith(`${lowerMember}:`) ||
    lowerRemarks.startsWith(`${lowerMember}-`)
  ) {
    return trimmedRemarks;
  }
  return `${trimmedMember} ${trimmedRemarks}`;
};

export const getTableMembershipRewards = (
  table?: Pick<TTableOptsData, "membership_reward" | "membership_rewards"> | null,
): MembershipReward[] => {
  if (Array.isArray(table?.membership_rewards) && table.membership_rewards.length > 0) {
    return Array.from(new Set(table.membership_rewards));
  }
  return table?.membership_reward ? [table.membership_reward] : [];
};

export const getPaidTableHours = (inValue: string, outValue: string, rewards: MembershipReward[] = []) => {
  const d = getTableDuration(inValue, outValue);
  const freeHours = rewards.includes("free_hour") ? 1 : 0;
  return Math.max(0, d.hours - freeHours);
};

export const getReservedMembershipRewards = (
  userId: string,
  activeTables: TTableOpts,
  excludeTableId?: string,
) => {
  let discounts = 0;
  let freeHours = 0;
  for (const table of activeTables) {
    if (!table || !table.in || table.id === excludeTableId) continue;
    if (table.membership_user_id !== userId || table.membership_rewards_settled) continue;
    const rewards = getTableMembershipRewards(table);
    if (rewards.includes("discount")) discounts += 1;
    if (rewards.includes("free_hour")) freeHours += 1;
  }
  return { discounts, freeHours };
};

export const normalizeMembershipUser = (user: TMembershipUser): TMembershipUser => {
  const currentStamps = Math.max(0, user.stamps || 0);
  const existingRemaining = Math.max(0, user.remainingFreeHours || 0);

  if (currentStamps >= MEMBERSHIP_FREE_HOUR_STAMP_GOAL) {
    const earnedCycles = Math.floor(currentStamps / MEMBERSHIP_FREE_HOUR_STAMP_GOAL);
    const unconsumedCycles = Math.max(0, earnedCycles - Math.max(0, user.freeHourClaimsSinceReset ?? 0));
    return {
      ...user,
      stamps: currentStamps % MEMBERSHIP_FREE_HOUR_STAMP_GOAL,
      remainingFreeHours: existingRemaining + unconsumedCycles,
      discountClaimsSinceReset: 0,
      freeHourClaimsSinceReset: 0,
      rewardAuditLog: [],
    };
  }

  return {
    ...user,
    stamps: currentStamps,
    remainingFreeHours: existingRemaining,
  };
};

export const addStampsWithRollover = (user: TMembershipUser, stampsDelta: number): TMembershipUser => {
  const base = normalizeMembershipUser(user);
  const nextStamps = Math.max(0, (base.stamps || 0) + stampsDelta);

  if (nextStamps >= MEMBERSHIP_FREE_HOUR_STAMP_GOAL) {
    const earnedFreeHours = Math.floor(nextStamps / MEMBERSHIP_FREE_HOUR_STAMP_GOAL);
    return {
      ...base,
      stamps: nextStamps % MEMBERSHIP_FREE_HOUR_STAMP_GOAL,
      remainingFreeHours: (base.remainingFreeHours || 0) + earnedFreeHours,
      discountClaimsSinceReset: 0,
      freeHourClaimsSinceReset: 0,
      rewardAuditLog: [],
    };
  }

  return {
    ...base,
    stamps: nextStamps,
  };
};

export const getAvailableMembershipRewards = (
  user: TMembershipUser,
  reserved: { discounts: number; freeHours: number } = { discounts: 0, freeHours: 0 },
) => {
  const normalized = normalizeMembershipUser(user);
  return {
    discounts: Math.max(
      0,
      Math.floor(normalized.stamps / MEMBERSHIP_DISCOUNT_STAMP_GOAL) -
        (normalized.discountClaimsSinceReset ?? normalized.redeemedDiscounts ?? 0) -
        reserved.discounts,
    ),
    freeHours: Math.max(0, (normalized.remainingFreeHours || 0) - reserved.freeHours),
  };
};

export const applyMembershipRewardToRate = (rate: number, reward?: MembershipReward | MembershipReward[]) => {
  const rewards = Array.isArray(reward) ? Array.from(new Set(reward)) : reward ? [reward] : [];
  if (rewards.includes("discount")) return Math.max(0, rate - MEMBERSHIP_DISCOUNT_AMOUNT);
  return rate;
};

export const calculateTableRate = ({
  inValue,
  outValue,
  isHappyHour,
  membershipUserId,
  membershipUserName,
  rewards = [],
}: {
  inValue: string;
  outValue: string;
  isHappyHour?: boolean | string;
  membershipUserId?: string;
  /** Required so no caller can forget the special member rate. */
  membershipUserName: string | undefined;
  rewards?: MembershipReward[];
}) => {
  if (isHappyHour) {
    return applyMembershipRewardToRate(750, rewards);
  }

  const d = getTableDuration(inValue, outValue);
  const freeMinutes = rewards.includes("free_hour") ? 60 : 0;
  const billableTotalMinutes = Math.max(0, d.totalMinutes - freeMinutes);
  const billableHours = Math.floor(billableTotalMinutes / 60);
  const midRate = billableTotalMinutes % 60;
  const inTime = dayjs(inValue);
  const { promoStart, promoEnd } = inTime.isValid()
    ? getMemberPromoWindow(inTime)
    : { promoStart: inTime, promoEnd: inTime };

  const isSpecialRate = hasSpecialMemberRate(membershipUserId, membershipUserName);
  const getRateForHourBlock = (hourIndex: number, blockDurationMinutes = 60) => {
    if (isSpecialRate) return SPECIAL_MEMBER_HOURLY_RATE;
    if (!membershipUserId || !inTime.isValid()) return HOURLY_RATE;
    const blockStart = inTime.add(hourIndex, "hour");
    const blockEnd = blockStart.add(blockDurationMinutes, "minute");
    return blockStart.isBefore(promoEnd) && blockEnd.isAfter(promoStart)
      ? MEMBER_PROMO_HOURLY_RATE
      : HOURLY_RATE;
  };

  let value = 0;
  for (let index = 0; index < billableHours; index += 1) {
    value += getRateForHourBlock(index);
  }

  if (midRate >= 30 + MID_THRESHOLD_RATE) {
    value += getRateForHourBlock(billableHours, midRate);
  } else if (midRate > MID_THRESHOLD_RATE) {
    value += 100;
  }

  return applyMembershipRewardToRate(value, rewards);
};

const updateRewardLogList = (
  log: TMembershipRewardLogEntry[] | undefined,
  reward: MembershipReward,
  amount: 1 | -1,
  source: "table" | "membership",
  redeemedAt: string,
  tableLabel?: string,
) => {
  const current = log || [];
  if (amount === 1) {
    return [...current, { reward, redeemedAt, source, ...(tableLabel ? { tableLabel } : {}) }];
  }

  let rollbackIndex = -1;
  for (let index = current.length - 1; index >= 0; index -= 1) {
    if (current[index].reward === reward && current[index].source === source) {
      rollbackIndex = index;
      break;
    }
  }
  return rollbackIndex < 0 ? current : current.filter((_, index) => index !== rollbackIndex);
};

const updateRewardsClaim = async (
  userId: string,
  rewards: MembershipReward[],
  amount: 1 | -1,
  source: "table" | "membership",
  tableLabel?: string,
) => {
  const uniqueRewards = Array.from(new Set(rewards));
  if (uniqueRewards.length === 0) return false;

  let updated = false;
  const redeemedAt = new Date().toISOString();

  await updateStorageItem<TMembershipUserList>(
    MEMBERSHIP_USERS_STORAGE_KEY,
    (users) =>
      users.map((user) => {
        if (user.id !== userId) return user;
        const baseUser = normalizeMembershipUser(user);
        if (amount === 1) {
          const available = getAvailableMembershipRewards(baseUser);
          if (uniqueRewards.includes("discount") && available.discounts <= 0) return baseUser;
          if (uniqueRewards.includes("free_hour") && available.freeHours <= 0) return baseUser;
        }

        updated = true;
        let nextUser = { ...baseUser };
        for (const reward of uniqueRewards) {
          nextUser =
            reward === "discount"
              ? {
                  ...nextUser,
                  redeemedDiscounts: Math.max(0, (nextUser.redeemedDiscounts || 0) + amount),
                  discountClaimsSinceReset: Math.max(
                    0,
                    (nextUser.discountClaimsSinceReset ?? nextUser.redeemedDiscounts ?? 0) + amount,
                  ),
                  rewardAuditLog: updateRewardLogList(
                    nextUser.rewardAuditLog,
                    reward,
                    amount,
                    source,
                    redeemedAt,
                    tableLabel,
                  ),
                  rewardHistory: updateRewardLogList(
                    nextUser.rewardHistory,
                    reward,
                    amount,
                    source,
                    redeemedAt,
                    tableLabel,
                  ),
                }
              : {
                  ...nextUser,
                  remainingFreeHours: Math.max(0, (nextUser.remainingFreeHours || 0) - amount),
                  redeemedFreeHours: Math.max(0, (nextUser.redeemedFreeHours || 0) + amount),
                  rewardAuditLog: updateRewardLogList(
                    nextUser.rewardAuditLog,
                    reward,
                    amount,
                    source,
                    redeemedAt,
                    tableLabel,
                  ),
                  rewardHistory: updateRewardLogList(
                    nextUser.rewardHistory,
                    reward,
                    amount,
                    source,
                    redeemedAt,
                    tableLabel,
                  ),
                };
        }
        return nextUser;
      }),
    [],
  );
  return updated;
};

export const claimMembershipRewards = (
  userId: string,
  rewards: MembershipReward[],
  source: "table" | "membership" = "membership",
  tableLabel?: string,
) => updateRewardsClaim(userId, rewards, 1, source, tableLabel);

export const claimMembershipReward = (
  userId: string,
  reward: MembershipReward,
  source: "table" | "membership" = "membership",
  tableLabel?: string,
) => updateRewardsClaim(userId, [reward], 1, source, tableLabel);

export const releaseMembershipRewards = (
  userId: string,
  rewards: MembershipReward[],
  source: "table" | "membership" = "table",
) => updateRewardsClaim(userId, rewards, -1, source);

export const releaseMembershipReward = (
  userId: string,
  reward: MembershipReward,
  source: "table" | "membership" = "table",
) => updateRewardsClaim(userId, [reward], -1, source);

export const resetMembershipStamps = async (userId: string) => {
  let updated = false;
  await updateStorageItem<TMembershipUserList>(
    MEMBERSHIP_USERS_STORAGE_KEY,
    (users) =>
      users.map((user) => {
        if (user.id !== userId) return user;
        updated = true;
        return {
          ...user,
          stamps: 0,
          remainingFreeHours: 0,
          redeemedDiscounts: 0,
          redeemedFreeHours: 0,
          discountClaimsSinceReset: 0,
          freeHourClaimsSinceReset: 0,
          rewardAuditLog: [],
        };
      }),
    [],
  );
  return updated;
};

export const settleMembershipForPaidTable = async (table: TTableOptsData) => {
  if (!table?.membership_user_id || table?.membership_rewards_settled) return false;

  const rewards = getTableMembershipRewards(table);
  const paidHours = table.membership_stamps_added ? 0 : getPaidTableHours(table.in, table.out, rewards);

  if (rewards.length === 0 && paidHours <= 0) return false;

  let settled = false;
  const redeemedAt = new Date().toISOString();

  await updateStorageItem<TMembershipUserList>(
    MEMBERSHIP_USERS_STORAGE_KEY,
    (users) =>
      users.map((user) => {
        if (user.id !== table.membership_user_id) return user;
        settled = true;

        let nextUser: TMembershipUser = normalizeMembershipUser(user);
        for (const reward of rewards) {
          nextUser =
            reward === "discount"
              ? {
                  ...nextUser,
                  redeemedDiscounts: Math.max(0, (nextUser.redeemedDiscounts || 0) + 1),
                  discountClaimsSinceReset: Math.max(
                    0,
                    (nextUser.discountClaimsSinceReset ?? nextUser.redeemedDiscounts ?? 0) + 1,
                  ),
                  rewardAuditLog: updateRewardLogList(
                    nextUser.rewardAuditLog,
                    reward,
                    1,
                    "table",
                    redeemedAt,
                    table.label,
                  ),
                  rewardHistory: updateRewardLogList(
                    nextUser.rewardHistory,
                    reward,
                    1,
                    "table",
                    redeemedAt,
                    table.label,
                  ),
                }
              : {
                  ...nextUser,
                  remainingFreeHours: Math.max(0, (nextUser.remainingFreeHours || 0) - 1),
                  redeemedFreeHours: Math.max(0, (nextUser.redeemedFreeHours || 0) + 1),
                  rewardAuditLog: updateRewardLogList(
                    nextUser.rewardAuditLog,
                    reward,
                    1,
                    "table",
                    redeemedAt,
                    table.label,
                  ),
                  rewardHistory: updateRewardLogList(
                    nextUser.rewardHistory,
                    reward,
                    1,
                    "table",
                    redeemedAt,
                    table.label,
                  ),
                };
        }

        if (paidHours > 0) {
          nextUser = addStampsWithRollover(nextUser, paidHours);
        }

        return nextUser;
      }),
    [],
  );

  return settled;
};

export const settleMembershipForPaidTableIds = async (tableIds: string[]) => {
  const uniqueIds = new Set(tableIds.filter(Boolean));
  if (uniqueIds.size === 0) return;

  const tablesToSettle: TTableOptsData[] = [];
  await updateStorageItem<TTableOpts>(
    "all_tables_list",
    (allTables) =>
      allTables.map((table) => {
        if (!uniqueIds.has(table.id) || !table.membership_user_id || table.membership_rewards_settled) {
          return table;
        }
        tablesToSettle.push(table);
        return {
          ...table,
          membership_rewards_settled: true,
          membership_stamps_added: true,
        };
      }),
    [],
  );

  for (const table of tablesToSettle) {
    await settleMembershipForPaidTable(table);
  }
};
