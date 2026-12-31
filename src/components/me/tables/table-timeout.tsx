import React from "react";
import { Input } from "@/components/ui/input";
import { Button } from "../../ui/button";
import { Card } from "../../ui/card";
import { InputSelect } from "@/components/ui/input-select";
import { TMembershipUserList, TTableOpts, TTableOptsData } from "./types";
import Payment from "../payment";
import { Textarea } from "@/components/ui/textarea";
import clsx from "clsx";
import { convertCurrency, getTotalAmount, parseAmount, roundToCentavos } from "@/lib/utils";
import storage, { onStorageChange } from "@/lib/localforage";
import {
  calculateTableRate,
  getAvailableMembershipRewards,
  getReservedMembershipRewards,
  getTableHourlyRate,
  getTableMembershipRewards,
  isWithinMemberPromoHours,
  MEMBERSHIP_USERS_STORAGE_KEY,
  normalizeMembershipUser,
  type MembershipReward,
} from "@/lib/membership-rewards";

interface IProps {
  data: TTableOptsData;
  setIsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  onConfirm: (callback: TTableOptsData) => void;
}

export default function TableTimeout({ data, setIsOpen, onConfirm }: IProps) {
  const [state, setState] = React.useState<TTableOptsData>();
  // Timing out takes two steps: payment, then membership. Ending an open time stays on one screen.
  const isTimeout = Boolean(data?.out);
  const [step, setStep] = React.useState<"payment" | "membership">("payment");
  const showPayment = !isTimeout || step === "payment";
  const showMembership = !isTimeout || step === "membership";
  const [membershipUsers, setMembershipUsers] = React.useState<TMembershipUserList>([]);
  const [activeTables, setActiveTables] = React.useState<TTableOpts>([]);

  React.useEffect(() => {
    setState({
      ...data,
      membership_rewards: getTableMembershipRewards(data),
    });
  }, [JSON.stringify(data)]);

  React.useEffect(() => {
    const load = async () => {
      setMembershipUsers((await storage.getItem<TMembershipUserList>(MEMBERSHIP_USERS_STORAGE_KEY)) || []);
      setActiveTables(((await storage.getItem<TTableOpts>("tables")) || []) as TTableOpts);
    };

    void load();
    return onStorageChange([MEMBERSHIP_USERS_STORAGE_KEY, "tables"], (key, value) => {
      if (key === MEMBERSHIP_USERS_STORAGE_KEY && Array.isArray(value)) {
        setMembershipUsers(value as TMembershipUserList);
      } else if (key === "tables" && Array.isArray(value)) {
        setActiveTables(value as TTableOpts);
      } else {
        void load();
      }
    });
  }, []);

  const currentRewards = getTableMembershipRewards(state);
  const normalizedMembershipUsers = React.useMemo(
    () => membershipUsers.map(normalizeMembershipUser),
    [membershipUsers],
  );
  const selectedMember = normalizedMembershipUsers.find(
    (user) => user.id === state?.membership_user_id,
  );
  const reservedRewards = selectedMember
    ? getReservedMembershipRewards(selectedMember.id, activeTables, state?.id)
    : { discounts: 0, freeHours: 0 };
  const availableRewards = selectedMember
    ? getAvailableMembershipRewards(selectedMember, reservedRewards)
    : null;
  const isRewardsSettled = Boolean(state?.membership_rewards_settled);
  const membershipOptions = React.useMemo(
    () =>
      normalizedMembershipUsers.map((user) => {
        const remainingHours = user.remainingFreeHours || 0;
        return {
          value: user.id,
          label: `${user.name}${user.phone ? ` · ${user.phone}` : ""} · ${user.stamps} stamps · ${remainingHours} remaining ${remainingHours === 1 ? "hr" : "hrs"}`,
        };
      }),
    [normalizedMembershipUsers],
  );

  const updateMembershipSelection = (nextMemberId: string, nextRewards: MembershipReward[]) => {
    const member = normalizedMembershipUsers.find((user) => user.id === nextMemberId);
    setState((prevState) => {
      if (!prevState) return prevState;
      const shouldRecalc = Boolean(prevState.out || prevState.is_happy_hour);
      const nextTableRate = shouldRecalc
        ? calculateTableRate({
            inValue: prevState.in,
            outValue: prevState.out,
            isHappyHour: prevState.is_happy_hour,
            membershipUserId: nextMemberId,
            rewards: nextRewards,
          })
        : Number.parseInt(prevState.table_rates || "0", 10) || 0;
      const totalOthers = getTotalAmount(prevState.others);
      const nextAmount = shouldRecalc
        ? nextTableRate > 0 || totalOthers > 0
          ? `${nextTableRate + totalOthers}`
          : ""
        : prevState.amount;

      return {
        ...prevState,
        membership_user_id: nextMemberId,
        membership_user_name: member?.name || (nextMemberId ? prevState.membership_user_name : ""),
        membership_rewards: nextRewards,
        membership_reward: nextRewards[0],
        table_rates: shouldRecalc ? `${nextTableRate}` : prevState.table_rates,
        amount: nextAmount,
        mop:
          shouldRecalc && nextTableRate + totalOthers <= 0
            ? [{ label: "", amount: "", remarks: "" }]
            : prevState.mop,
      };
    });
  };

  const toggleReward = (reward: MembershipReward) => {
    const memberId = state?.membership_user_id || "";
    if (!memberId) return;
    const isSelected = currentRewards.includes(reward);
    const nextRewards = isSelected
      ? currentRewards.filter((item) => item !== reward)
      : [...currentRewards, reward];
    updateMembershipSelection(memberId, nextRewards);
  };

  const activeHourlyRate = getTableHourlyRate(state?.in, state?.membership_user_id, state?.out);
  const isMemberPromoRate =
    Boolean(state?.membership_user_id) && isWithinMemberPromoHours(state?.in, state?.out);

  const totalPaid = getTotalAmount(state?.mop);
  const balance = roundToCentavos(parseAmount(state?.amount) - totalPaid);

  return (
    <div
      className='fixed bg-black/90 top-0 left-0 h-screen w-screen flex justify-center items-start cursor-pointer z-50 pt-10'
      onClick={() => {
        setIsOpen((prevState) => !prevState);
      }}
    >
      <Card
        className='min-w-md p-5 cursor-default'
        onClick={(e) => {
          e.stopPropagation();
        }}
      >
        <div className='text-base pb-3'>
          {!state?.out ? (
            <>
              Are you sure you want to <strong>Calculate</strong> and end the <strong>Open Time</strong>?
            </>
          ) : (
            <>
              Are you sure you want to <strong>Time out Table #{state?.value?.split("_")?.[1]}</strong>?
            </>
          )}
        </div>

        <div className='space-y-3 pb-3'>
          {showMembership && (
          <div className='flex items-start gap-2'>
            <div className='w-32 pt-2 font-semibold'>Membership:</div>
            <div className='flex-1 space-y-2'>
              <InputSelect
                value={state?.membership_user_id || ""}
                options={membershipOptions}
                placeholder='Select membership user'
                searchPlaceholder='Search membership users...'
                emptyMessage='No membership user found.'
                allowCreate={false}
                clearOnReselect
                disabled={isRewardsSettled}
                onValueChange={(userId) => {
                  updateMembershipSelection(userId, []);
                }}
              />
              {selectedMember && (
                <div className='space-y-2'>
                  <div className='flex flex-wrap items-center gap-2 text-xs'>
                    <span
                      className={clsx("rounded px-2 py-0.5 font-semibold", {
                        "bg-emerald-100 text-emerald-800": (availableRewards?.freeHours ?? 0) > 0,
                        "bg-slate-100 text-slate-600": (availableRewards?.freeHours ?? 0) <= 0,
                      })}
                    >
                      Remaining hours: {availableRewards?.freeHours ?? 0}
                    </span>
                    <span className='text-muted-foreground'>
                      {selectedMember.stamps} {selectedMember.stamps === 1 ? "stamp" : "stamps"} ·{" "}
                      {isMemberPromoRate
                        ? `₱${activeHourlyRate}/hr member rate (9AM–3PM)`
                        : `₱${activeHourlyRate}/hr (₱120/hr during 9AM–3PM)`}
                    </span>
                  </div>
                  <div className='flex flex-wrap gap-2'>
                    <Button
                      type='button'
                      size='sm'
                      variant={currentRewards.includes("discount") ? "default" : "outline"}
                      disabled={
                        isRewardsSettled ||
                        (!currentRewards.includes("discount") &&
                          (!availableRewards || availableRewards.discounts <= 0))
                      }
                      onClick={() => toggleReward("discount")}
                      className='cursor-pointer'
                    >
                      Discount ₱50
                    </Button>
                    <Button
                      type='button'
                      size='sm'
                      variant={currentRewards.includes("free_hour") ? "default" : "outline"}
                      disabled={
                        isRewardsSettled ||
                        (!currentRewards.includes("free_hour") &&
                          (!availableRewards || availableRewards.freeHours <= 0))
                      }
                      onClick={() => toggleReward("free_hour")}
                      className='cursor-pointer'
                    >
                      Free 1 hour
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </div>
          )}

          {state?.out && (
            <div className='flex gap-2'>
              <div className='w-32 font-semibold'>Total Amount:</div>
              <div className='flex-1 font-bold'>
                {convertCurrency(parseAmount(state?.amount))}
              </div>
            </div>
          )}
          {isTimeout && step === "membership" && (
            <>
              <div className='flex gap-2'>
                <div className='w-32 font-semibold'>Payment:</div>
                <div className='flex-1 font-bold'>{convertCurrency(totalPaid)}</div>
              </div>
              {balance !== 0 && (
                <div className={clsx("flex gap-2", balance > 0 ? "text-red-600" : "text-blue-600")}>
                  <div className='w-32 font-semibold'>{balance > 0 ? "Pending:" : "Change:"}</div>
                  <div className='flex-1 font-bold'>{convertCurrency(Math.abs(balance))}</div>
                </div>
              )}
            </>
          )}
        </div>

        {showPayment && state?.out && parseAmount(state?.amount) > 0 && (
          <>
            <div className='flex gap-2'>
              <div className='w-32 font-semibold'>Payment:</div>

              <div className='flex flex-col gap-2 flex-1'>
                {state?.mop?.map((item, key) => (
                  <div className='flex items-center gap-2' key={key}>
                    <div className='flex flex-col'>
                      <Input
                        placeholder='Amount'
                        className='!w-48'
                        type='number'
                        value={item?.amount}
                        onChange={(v) => {
                          // @ts-expect-error
                          setState((prevState) => ({
                            ...prevState,
                            mop: prevState?.mop?.map((x, y) => {
                              if (y === key) {
                                return {
                                  ...x,
                                  amount: v.target.value,
                                };
                              }

                              return x;
                            }),
                          }));
                        }}
                      />
                      <small className='pt-px text-red-500 opacity-0'>RA</small>
                    </div>
                    <div className='flex flex-col'>
                      <Payment
                        mop={item?.label}
                        className={clsx({
                          "border-red-500":
                            parseAmount(item?.amount) > 0 && (item?.label || "")?.length <= 0,
                        })}
                        onPayClick={(type) => {
                          // @ts-expect-error
                          setState((prevState) => ({
                            ...prevState,
                            mop: prevState?.mop?.map((x, y) => {
                              if (y === key) {
                                return {
                                  ...x,
                                  label: type,
                                };
                              }

                              return x;
                            }),
                          }));
                        }}
                      />
                      {parseAmount(item?.amount) > 0 && (item?.label || "")?.length <= 0 ? (
                        <small className='pt-px text-red-500'>MOP is required.</small>
                      ) : (
                        <small className='pt-px text-red-500 opacity-0'>RA</small>
                      )}
                    </div>

                    <div className='flex flex-col'>
                      {state?.mop?.length === key + 1 && (
                        <Button
                          size={"xl"}
                          className='w-20 font-bold cursor-pointer'
                          onClick={() => {
                            // @ts-expect-error
                            setState((prevState) => ({
                              ...prevState,
                              mop: [
                                ...prevState?.mop,
                                {
                                  label: "",
                                  amount: "",
                                  remarks: "",
                                },
                              ],
                            }));
                          }}
                        >
                          <span>Add</span>
                        </Button>
                      )}
                      {state?.mop?.length !== key + 1 && (
                        <Button
                          variant='destructive'
                          size={"xl"}
                          className='w-20 font-bold cursor-pointer'
                          onClick={() => {
                            // @ts-expect-error
                            setState((prevState) => ({
                              ...prevState,
                              mop: prevState?.mop?.filter((x, y) => y !== key),
                            }));
                          }}
                        >
                          <span>Remove</span>
                        </Button>
                      )}
                      <small className='pt-px text-red-500 opacity-0'>RA</small>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className='flex gap-2'>
              <div className='w-32 font-semibold'>Remarks:</div>

              <div className='flex-1'>
                <Textarea
                  placeholder='Type your message here.'
                  className='w-full'
                  value={state?.remarks}
                  onChange={(v) => {
                    // @ts-expect-error
                    setState((prevState) => ({
                      ...prevState,
                      remarks: v.target.value,
                    }));
                  }}
                />
              </div>
            </div>
          </>
        )}

        <div className='flex gap-2'>
          <Button
            size='xl'
            className={"cursor-pointer flex-1"}
            onClick={() => {
              if (isTimeout && step === "payment") {
                setStep("membership");
                return;
              }
              onConfirm(state);
            }}
            disabled={state?.mop?.some(
              (x) => parseAmount(x?.amount) > 0 && (x?.label || "")?.length <= 0,
            )}
          >
            {isTimeout && step === "payment" ? "Proceed" : "Confirm"}
          </Button>
          <Button
            size='xl'
            className={"cursor-pointer flex-1"}
            variant={"outline"}
            onClick={() => {
              if (isTimeout && step === "membership") {
                setStep("payment");
                return;
              }
              setIsOpen((prevState) => !prevState);
            }}
          >
            {isTimeout && step === "membership" ? "Back" : "Cancel"}
          </Button>
        </div>
      </Card>
    </div>
  );
}
