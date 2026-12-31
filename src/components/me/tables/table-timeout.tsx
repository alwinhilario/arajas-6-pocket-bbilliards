import React from "react";
import { Input } from "@/components/ui/input";
import { Button } from "../../ui/button";
import { Modal } from "../shared/modal";
import { peso } from "../shared/section";
import { InputSelect } from "@/components/ui/input-select";
import { TMembershipUserList, TTableOpts, TTableOptsData } from "./types";
import Payment from "../payment";
import { Textarea } from "@/components/ui/textarea";
import clsx from "clsx";
import { getOrderPayments, getPaidOrders } from "@/lib/order-payments";
import { getTotalAmount, parseAmount, roundToCentavos } from "@/lib/utils";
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

  const paidOrders = isTimeout ? getPaidOrders(state) : [];
  const paidOrdersTotal = getTotalAmount(paidOrders);
  const leftToPay = roundToCentavos(parseAmount(state?.amount) - paidOrdersTotal);
  const totalPaid = roundToCentavos(paidOrdersTotal + getTotalAmount(state?.mop));
  const balance = roundToCentavos(parseAmount(state?.amount) - totalPaid);

  const close = () => setIsOpen(false);
  const isMembershipStep = isTimeout && step === "membership";

  return (
    <Modal
      title={isTimeout ? `Time Out · ${data.label}` : `End open time · ${data.label}`}
      description={
        isTimeout ? (isMembershipStep ? "Step 2 of 2: Member" : "Step 1 of 2: Payment") : "Stops the clock and works out the total."
      }
      closeOnBackdrop={false}
      onClose={close}
      footer={
        <>
          <Button
            size='xl'
            variant='outline'
            className='cursor-pointer'
            onClick={() => (isMembershipStep ? setStep("payment") : close())}
          >
            {isMembershipStep ? "Back" : "Cancel"}
          </Button>
          <Button
            size='xl'
            className='cursor-pointer font-semibold'
            disabled={state?.mop?.some((x) => parseAmount(x?.amount) > 0 && (x?.label || "")?.length <= 0)}
            onClick={() => {
              if (isTimeout && step === "payment") {
                setStep("membership");
                return;
              }
              onConfirm(state);
            }}
          >
            {isTimeout ? (isMembershipStep ? "Confirm time out" : "Proceed") : "Calculate"}
          </Button>
        </>
      }
    >
        <div className='space-y-3 pb-3'>
          {showMembership && (
          <div className='flex items-start gap-2'>
            <div className='w-32 pt-2 font-semibold'>Member</div>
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
                  <div className='flex flex-wrap items-center gap-2 text-sm'>
                    <span
                      className={clsx("rounded px-2 py-0.5 font-semibold", {
                        "bg-accent text-accent-foreground": (availableRewards?.freeHours ?? 0) > 0,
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
                      size='xl'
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
                      size='xl'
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
              <div className='w-32 font-semibold'>Total</div>
              <div className='flex-1 text-2xl font-bold'>
                {peso(parseAmount(state?.amount))}
              </div>
            </div>
          )}
          {paidOrdersTotal > 0 && step === "payment" && (
            <>
              <div className='flex gap-2'>
                <div className='w-32 font-semibold'>Paid orders</div>
                <div className='flex-1'>
                  <div className='font-bold'>{peso(paidOrdersTotal)}</div>
                  <div className='text-sm text-muted-foreground capitalize'>
                    {getOrderPayments(state)
                      .map((payment) => `${payment.label} ${peso(parseAmount(payment.amount))}`)
                      .join(" · ")}
                  </div>
                </div>
              </div>
              <div className='flex gap-2'>
                <div className='w-32 font-semibold'>Left to pay</div>
                <div className='flex-1 text-2xl font-bold'>{peso(Math.max(0, leftToPay))}</div>
              </div>
            </>
          )}
          {isTimeout && step === "membership" && (
            <>
              <div className='flex gap-2'>
                <div className='w-32 font-semibold'>Payment</div>
                <div className='flex-1 font-bold'>{peso(totalPaid)}</div>
              </div>
              {balance !== 0 && (
                <div className={clsx("flex gap-2", balance > 0 ? "text-red-600" : "text-blue-600")}>
                  <div className='w-32 font-semibold'>{balance > 0 ? "Goes to Pending" : "Change"}</div>
                  <div className='flex-1 font-bold'>{peso(Math.abs(balance))}</div>
                </div>
              )}
            </>
          )}
        </div>

        {showPayment && state?.out && parseAmount(state?.amount) > 0 && (
          <>
            <div className={clsx("flex gap-2 pb-3", { hidden: leftToPay <= 0 })}>
              <div className='w-32 pt-2.5 font-semibold'>Payment</div>

              <div className='flex flex-col gap-2 flex-1'>
                {state?.mop?.map((item, key) => (
                  <div className='flex items-start gap-2' key={key}>
                    <div className='min-w-0 flex-1'>
                      <Input
                        placeholder='Amount'
                        className='w-full'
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
                        <small className='pt-px text-red-500'>Choose how it was paid</small>
                      ) : null}
                    </div>

                    <div className='flex flex-col'>
                      {state?.mop?.length === key + 1 && (
                        <Button
                          size='xl'
                          variant='outline'
                          className='w-20 cursor-pointer'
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
                          <span>+ Split</span>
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
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className='flex gap-2'>
              <div className='w-32 font-semibold'>Remarks</div>

              <div className='flex-1'>
                <Textarea
                  aria-label='Remarks'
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
    </Modal>
  );
}
