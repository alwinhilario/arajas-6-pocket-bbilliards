"use client";

import React from "react";
import dayjs from "dayjs";
import { FaEye, FaIdCard, FaPlus, FaRedo, FaSearch, FaTrash } from "react-icons/fa";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import storage, { onStorageChange, updateStorageItem } from "@/lib/localforage";
import type { TMembershipUser, TMembershipUserList } from "../tables/types";
import {
  addStampsWithRollover,
  claimMembershipReward,
  getAvailableMembershipRewards,
  MEMBERSHIP_DISCOUNT_STAMP_GOAL,
  MEMBERSHIP_FREE_HOUR_STAMP_GOAL,
  normalizeMembershipUser,
} from "@/lib/membership-rewards";
import clsx from "clsx";
import { MdDoubleArrow } from "react-icons/md";

const STORAGE_KEY = "membership_users";

type Confirmation =
  | { kind: "delete"; user: TMembershipUser }
  | { kind: "reward"; user: TMembershipUser; reward: "discount" | "freeHour" }
  | { kind: "resetStamps"; user: TMembershipUser }
  | null;

export default function Membership() {
  const [users, setUsers] = React.useState<TMembershipUserList>([]);
  const [formOpen, setFormOpen] = React.useState(false);
  const [editingUser, setEditingUser] = React.useState<TMembershipUser | null>(null);
  const [detailsUserId, setDetailsUserId] = React.useState<string | null>(null);
  const [confirmation, setConfirmation] = React.useState<Confirmation>(null);
  const [name, setName] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [searchQuery, setSearchQuery] = React.useState("");

  const filteredUsers = React.useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return users;
    return users.filter((user) => user.name.toLowerCase().includes(query));
  }, [searchQuery, users]);

  React.useEffect(() => {
    const load = async () => {
      const stored = (await storage.getItem<TMembershipUserList>(STORAGE_KEY)) || [];
      const normalized = stored.map(normalizeMembershipUser);
      const changed = normalized.some(
        (user, index) =>
          user.stamps !== stored[index]?.stamps ||
          (user.remainingFreeHours || 0) !== (stored[index]?.remainingFreeHours || 0),
      );
      if (changed) {
        await storage.setItem(STORAGE_KEY, normalized);
      }
      setUsers(normalized);
    };
    void load();
    return onStorageChange(STORAGE_KEY, (key, value) => {
      if (Array.isArray(value)) setUsers((value as TMembershipUserList).map(normalizeMembershipUser));
      else void load();
    });
  }, []);

  const saveUpdate = async (update: (current: TMembershipUserList) => TMembershipUserList) => {
    const updated = await updateStorageItem<TMembershipUserList>(STORAGE_KEY, update, []);
    setUsers(updated);
  };

  const openForm = (user?: TMembershipUser) => {
    setEditingUser(user || null);
    setName(user?.name || "");
    setPhone(user?.phone || "");
    setFormOpen(true);
  };

  const saveUser = async () => {
    const normalizedName = name.trim();
    if (!normalizedName) return;

    if (editingUser) {
      await saveUpdate((current) =>
        current.map((user) =>
          user.id === editingUser.id ? { ...user, name: normalizedName, phone: phone.trim() } : user,
        ),
      );
    } else {
      const user: TMembershipUser = {
        id: `${dayjs().format("YYYYMMDDHHmmssSSS")}-${Math.random().toString(36).slice(2, 8)}`,
        name: normalizedName,
        phone: phone.trim(),
        stamps: 0,
        remainingFreeHours: 0,
        redeemedDiscounts: 0,
        redeemedFreeHours: 0,
        discountClaimsSinceReset: 0,
        freeHourClaimsSinceReset: 0,
        createdAt: dayjs().toISOString(),
      };
      await saveUpdate((current) => [...current, user]);
    }

    setFormOpen(false);
    setEditingUser(null);
    setName("");
    setPhone("");
  };

  const updateStamps = async (userId: string, amount: number) => {
    await saveUpdate((current) =>
      current.map((user) => (user.id === userId ? addStampsWithRollover(user, amount) : user)),
    );
  };

  const confirmAction = async () => {
    if (!confirmation) return;
    const action = confirmation;

    if (action.kind === "delete") {
      await saveUpdate((current) => current.filter((user) => user.id !== action.user.id));
    } else if (action.kind === "reward") {
      await claimMembershipReward(action.user.id, action.reward === "discount" ? "discount" : "free_hour");
    } else {
      await saveUpdate((current) =>
        current.map((user) =>
          user.id === action.user.id
            ? {
                ...user,
                stamps: 0,
                remainingFreeHours: 0,
                redeemedDiscounts: 0,
                redeemedFreeHours: 0,
                discountClaimsSinceReset: 0,
                freeHourClaimsSinceReset: 0,
                rewardAuditLog: [],
              }
            : user,
        ),
      );
    }

    setConfirmation(null);
  };

  return (
    <Card className='space-y-5 p-5'>
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingUser ? "Edit member" : "Add membership user"}</DialogTitle>
            <DialogDescription>
              Add a member and keep their loyalty stamps and reward claims here.
            </DialogDescription>
          </DialogHeader>
          <div className='space-y-3'>
            <label className='block space-y-1'>
              <span className='font-semibold'>Name</span>
              <Input autoFocus value={name} onChange={(event) => setName(event.target.value)} />
            </label>
            <label className='block space-y-1'>
              <span className='font-semibold'>Phone (optional)</span>
              <Input value={phone} onChange={(event) => setPhone(event.target.value)} />
            </label>
          </div>
          <DialogFooter>
            <Button variant='outline' onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button disabled={!name.trim()} onClick={() => void saveUser()}>
              Save member
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={detailsUserId !== null} onOpenChange={(open) => !open && setDetailsUserId(null)}>
        <DialogContent className='max-h-[90vh] max-w-6xl overflow-y-auto'>
          {users
            .filter((user) => user.id === detailsUserId)
            .map((user) => {
              const rewards = getAvailableMembershipRewards(user);
              const claimedDiscounts = user.discountClaimsSinceReset ?? user.redeemedDiscounts ?? 0;
              const claimedFreeHours = user.freeHourClaimsSinceReset ?? user.redeemedFreeHours ?? 0;
              const redemptionAudit = [...(user.rewardAuditLog || [])].reverse();
              return (
                <React.Fragment key={user.id}>
                  <DialogHeader>
                    <DialogTitle>{user.name}</DialogTitle>
                    <DialogDescription>
                      {user.phone || "Membership stamp card"} · {user.stamps}{" "}
                      {user.stamps === 1 ? "stamp" : "stamps"}
                    </DialogDescription>
                  </DialogHeader>
                  <div className='space-y-4'>
                    <div className='grid grid-cols-5 justify-items-center gap-3'>
                      {Array.from({ length: MEMBERSHIP_FREE_HOUR_STAMP_GOAL }, (_, index) => {
                        const earned = index < user.stamps;
                        const canAdd = index === user.stamps;
                        const canRemove = index === user.stamps - 1;
                        const clickable = canAdd || canRemove;
                        return (
                          <button
                            type='button'
                            key={index}
                            aria-label={`Stamp ${index + 1}${earned ? ", earned" : ""}${
                              canAdd ? ", click to add" : canRemove ? ", click to remove" : ""
                            }`}
                            aria-pressed={earned}
                            disabled={!clickable}
                            onClick={() => void updateStamps(user.id, canAdd ? 1 : -1)}
                            className={`relative flex h-12 w-12 items-center justify-center rounded-full border text-base font-bold transition-colors ${(() => {
                              // if (earned && canRemove)
                              //   return "border-green-500 bg-green-500 text-white hover:ring-green-200";

                              return earned
                                ? "border-amber-400 bg-amber-400 text-gray-950"
                                : "border-dashed border-gray-300 bg-gray-50 text-gray-500";
                            })()} ${
                              clickable
                                ? "cursor-pointer hover:border-amber-600 hover:ring-2 hover:ring-amber-200"
                                : "cursor-not-allowed opacity-50"
                            }`}
                          >
                            {earned && canRemove && (
                              <div className='absolute right-[-1.42rem] text-gray-800'>
                                <MdDoubleArrow className='h-5 w-5' />
                              </div>
                            )}
                            {index + 1}
                          </button>
                        );
                      })}
                    </div>
                    <div className='flex flex-wrap gap-2 text-xs'>
                      <span
                        className={clsx("rounded font-semibold px-2.5 py-1 ", {
                          "text-white bg-green-500": rewards.discounts > 0,
                          "border-dashed border-gray-500 border": rewards.discounts <= 0,
                        })}
                      >
                        {rewards.discounts > 0
                          ? `₱50 discounts - Redeemable`
                          : "₱50 discounts - Not Redeemable (10 stamps)"}
                      </span>
                      <span
                        className={clsx("rounded font-semibold px-2.5 py-1", {
                          "bg-emerald-600 text-white": (user.remainingFreeHours || 0) > 0,
                          "border border-gray-300 bg-gray-100 text-gray-700":
                            (user.remainingFreeHours || 0) <= 0,
                        })}
                      >
                        Remaining hours: {user.remainingFreeHours || 0}
                      </span>
                    </div>
                    {redemptionAudit.length > 0 ? (
                      <></>
                    ) : claimedDiscounts > 0 || claimedFreeHours > 0 ? (
                      <div className='flex flex-wrap gap-2 text-xs'>
                        {claimedDiscounts > 0 && (
                          <span className='rounded bg-emerald-100 px-2 py-1 font-semibold text-emerald-900'>
                            Claimed ₱50 discount × {claimedDiscounts}
                          </span>
                        )}
                        {claimedFreeHours > 0 && (
                          <span className='rounded bg-emerald-100 px-2 py-1 font-semibold text-emerald-900'>
                            Claimed free hour × {claimedFreeHours}
                          </span>
                        )}
                      </div>
                    ) : null}
                    <div className='grid grid-cols-3 gap-5 border-t pt-4'>
                      {/* <Button
                        size='sm'
                        variant='secondary'
                        disabled={rewards.discounts === 0}
                        onClick={() => setConfirmation({ kind: "reward", user, reward: "discount" })}
                        className='cursor-pointer'
                      >
                        Redeem ₱50 off
                      </Button>
                      <Button
                        size='sm'
                        variant='secondary'
                        disabled={rewards.freeHours === 0}
                        onClick={() => setConfirmation({ kind: "reward", user, reward: "freeHour" })}
                        className='cursor-pointer'
                      >
                        Redeem free hour
                      </Button> */}

                      <Button
                        // size='sm'
                        variant='destructive'
                        disabled={
                          user.stamps === 0 &&
                          (user.remainingFreeHours || 0) === 0 &&
                          (user.rewardAuditLog?.length || 0) === 0 &&
                          (user.redeemedDiscounts || 0) === 0 &&
                          (user.redeemedFreeHours || 0) === 0
                        }
                        onClick={() => setConfirmation({ kind: "resetStamps", user })}
                        className='cursor-pointer px-3'
                      >
                        <FaRedo /> Reset
                      </Button>
                    </div>

                    <div className='space-y-2 border-t pt-4'>
                      <div>
                        <h3 className='text-sm font-bold'>Claimed Rewards History</h3>
                        <p className='text-xs text-muted-foreground'>
                          History of claimed ₱50 discounts and free 1 hour rewards.
                        </p>
                      </div>
                      {(user.rewardHistory || []).length > 0 ? (
                        <div className='max-h-56 overflow-y-auto rounded-md border'>
                          <ul className='divide-y'>
                            {[...(user.rewardHistory || [])].reverse().map((entry, index) => (
                              <li
                                key={`${entry.redeemedAt}-${entry.reward}-${index}`}
                                className='flex flex-wrap items-center justify-between gap-2 bg-white px-3 py-2 text-xs'
                              >
                                <div className='flex flex-wrap items-center gap-2'>
                                  <span
                                    className={clsx("rounded px-2 py-0.5 font-semibold", {
                                      "bg-amber-100 text-amber-900": entry.reward === "free_hour",
                                      "bg-emerald-100 text-emerald-900": entry.reward === "discount",
                                    })}
                                  >
                                    {entry.reward === "discount" ? "₱50 discount" : "Free 1 hour"}
                                  </span>
                                  <span className='text-muted-foreground'>
                                    {entry.source === "table" ? entry.tableLabel || "Table" : "Membership"}
                                  </span>
                                </div>
                                <time className='text-muted-foreground' dateTime={entry.redeemedAt}>
                                  {dayjs(entry.redeemedAt).format("MMM D, YYYY h:mm A")}
                                </time>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : (
                        <p className='text-xs text-muted-foreground'>No claimed rewards yet.</p>
                      )}
                    </div>
                  </div>
                </React.Fragment>
              );
            })}
        </DialogContent>
      </Dialog>

      <Dialog open={confirmation !== null} onOpenChange={(open) => !open && setConfirmation(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {confirmation?.kind === "delete"
                ? "Delete membership user?"
                : confirmation?.kind === "resetStamps"
                  ? "Refresh membership stamps?"
                  : confirmation?.reward === "discount"
                    ? "Redeem ₱50 discount?"
                    : "Redeem free hour?"}
            </DialogTitle>
            <DialogDescription>
              {confirmation?.kind === "delete"
                ? `This will permanently delete ${confirmation.user.name} and their membership records.`
                : confirmation?.kind === "resetStamps"
                  ? `This resets ${confirmation.user.name}'s stamps, remaining free hours, claimed reward counts, and redemption log.`
                  : confirmation
                    ? `${confirmation.user.name}'s stamp balance will stay the same. This reward can only be claimed once per earned stamp milestone.`
                    : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant='outline' onClick={() => setConfirmation(null)}>
              Cancel
            </Button>
            <Button variant='destructive' onClick={() => void confirmAction()}>
              {confirmation?.kind === "delete"
                ? "Delete member"
                : confirmation?.kind === "resetStamps"
                  ? "Refresh stamps"
                  : "Confirm reward"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <div className='flex flex-wrap items-center justify-between gap-3'>
        <div>
          <h2 className='flex items-center gap-2 text-lg font-bold'>
            <FaIdCard className='text-amber-500' /> Membership
          </h2>
          <p className='text-sm text-muted-foreground'>
            Manage stamps manually. {MEMBERSHIP_DISCOUNT_STAMP_GOAL} stamps: ₱50 off ·{" "}
            {MEMBERSHIP_FREE_HOUR_STAMP_GOAL} stamps: +1 remaining free hour (resets stamps).
          </p>
        </div>
        <div className='flex flex-wrap items-center gap-2'>
          <div className='relative w-64'>
            <FaSearch className='pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground' />
            <Input
              type='search'
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder='Search member by name...'
              aria-label='Search member by name'
              className='pl-8'
            />
          </div>
          <Button onClick={() => openForm()}>
            <FaPlus className='h-4 w-4' /> Add member
          </Button>
        </div>
      </div>

      {filteredUsers.length > 0 ? (
        <div className='overflow-hidden rounded-md border'>
          <ul className='divide-y'>
            {filteredUsers.map((user) => {
              const redemptionAudit = [...(user.rewardAuditLog || [])].reverse();
              const claimedDiscounts = user.discountClaimsSinceReset ?? user.redeemedDiscounts ?? 0;
              const claimedFreeHours = user.freeHourClaimsSinceReset ?? user.redeemedFreeHours ?? 0;
              return (
                <li
                  key={user.id}
                  className='flex flex-wrap items-center justify-between gap-3 bg-white px-4 py-3'
                >
                  <div className='min-w-0'>
                    <div className='flex flex-wrap items-center gap-x-3 gap-y-1'>
                      <p className='truncate font-semibold'>{user.name}</p>
                      <span
                        className={clsx("rounded-full px-2.5 py-0.5 text-xs font-semibold", {
                          "bg-emerald-100 text-emerald-800": (user.remainingFreeHours || 0) > 0,
                          "bg-gray-100 text-gray-600": (user.remainingFreeHours || 0) <= 0,
                        })}
                      >
                        Remaining hours: {user.remainingFreeHours || 0}
                      </span>
                      <div
                        className='flex flex-wrap items-center gap-1'
                        aria-label={`${user.stamps} of ${MEMBERSHIP_FREE_HOUR_STAMP_GOAL} stamps`}
                      >
                        {Array.from({ length: MEMBERSHIP_FREE_HOUR_STAMP_GOAL }, (_, index) => (
                          <span
                            key={index}
                            aria-hidden='true'
                            className={`flex h-5 w-5 items-center justify-center rounded-full border text-[10px] font-bold ${
                              index < user.stamps
                                ? "border-amber-400 bg-amber-400 text-gray-950"
                                : "border-dashed border-gray-300 bg-gray-50 text-gray-500"
                            }`}
                          >
                            {index + 1}
                          </span>
                        ))}
                      </div>
                    </div>
                    {user.phone && <p className='text-sm text-muted-foreground'>{user.phone}</p>}
                    <div className='mt-1 flex flex-wrap gap-1'>
                      {redemptionAudit.length > 0 ? (
                        redemptionAudit.map((entry, index) => (
                          <span
                            key={`${entry.redeemedAt}-${entry.reward}-${index}`}
                            // className='rounded bg-emerald-100 px-1.5 py-0.5 text-xs font-semibold text-emerald-900'
                          >
                            {/* Redeemed {entry.reward === "discount" ? "₱50" : "free hour"} ·{" "} */}
                            {/* {dayjs(entry.redeemedAt).format("MMM D")} */}
                          </span>
                        ))
                      ) : (
                        <>
                          {claimedDiscounts > 0 && (
                            <span className='rounded bg-emerald-100 px-1.5 py-0.5 text-xs font-semibold text-emerald-900'>
                              Claimed ₱50 × {claimedDiscounts}
                            </span>
                          )}
                          {claimedFreeHours > 0 && (
                            <span className='rounded bg-emerald-100 px-1.5 py-0.5 text-xs font-semibold text-emerald-900'>
                              Claimed free hour × {claimedFreeHours}
                            </span>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                  <div className='flex flex-wrap items-center gap-2'>
                    <Button size='sm' variant='outline' onClick={() => setDetailsUserId(user.id)}>
                      <FaEye /> View details
                    </Button>
                    <Button size='sm' variant='outline' onClick={() => openForm(user)}>
                      Edit
                    </Button>
                    <Button
                      size='sm'
                      variant='destructive'
                      onClick={() => setConfirmation({ kind: "delete", user })}
                    >
                      <FaTrash /> Delete
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        <div className='rounded-lg border border-dashed p-8 text-center text-muted-foreground'>
          {users.length > 0
            ? `No members found matching "${searchQuery.trim()}".`
            : "No membership users yet. Add a member to start tracking stamps."}
        </div>
      )}

      {(() => {
        const rewardHistoryEntries = users
          .flatMap((user) =>
            (user.rewardHistory || []).map((entry, index) => ({
              ...entry,
              userId: user.id,
              userName: user.name,
              key: `${user.id}-${entry.redeemedAt}-${entry.reward}-${index}`,
            })),
          )
          .sort((a, b) => dayjs(b.redeemedAt).valueOf() - dayjs(a.redeemedAt).valueOf());

        if (rewardHistoryEntries.length === 0) return null;

        return (
          <div className='space-y-3 border-t pt-4 hidden'>
            <div>
              <h3 className='text-base font-bold'>Claimed Rewards History</h3>
              <p className='text-xs text-muted-foreground'>
                History of claimed ₱50 discounts and free 1 hour rewards.
              </p>
            </div>
            <div className='max-h-72 overflow-y-auto rounded-md border'>
              <ul className='divide-y'>
                {rewardHistoryEntries.map((entry) => (
                  <li
                    key={entry.key}
                    className='flex flex-wrap items-center justify-between gap-2 bg-white px-4 py-2.5 text-sm'
                  >
                    <div className='flex flex-wrap items-center gap-2'>
                      <span className='font-semibold'>{entry.userName}</span>
                      <span
                        className={clsx("rounded px-2 py-0.5 text-xs font-semibold", {
                          "bg-amber-100 text-amber-900": entry.reward === "free_hour",
                          "bg-emerald-100 text-emerald-900": entry.reward === "discount",
                        })}
                      >
                        {entry.reward === "discount" ? "₱50 discount" : "Free 1 hour"}
                      </span>
                      <span className='text-xs text-muted-foreground'>
                        {entry.source === "table" ? entry.tableLabel || "Table" : "Membership"}
                      </span>
                    </div>
                    <time className='text-xs text-muted-foreground' dateTime={entry.redeemedAt}>
                      {dayjs(entry.redeemedAt).format("MMM D, YYYY h:mm A")}
                    </time>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        );
      })()}
    </Card>
  );
}
