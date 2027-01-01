import { cn, getTotalAmount, parseAmount } from "@/lib/utils";
import React from "react";
import dayjs from "dayjs";
import { Button } from "../../ui/button";
import { FormButtons, FormError, Modal } from "../shared/modal";
import { peso } from "../shared/section";
import Payment from "../payment";
import { Input } from "../../ui/input";
import customParseFormat from "dayjs/plugin/customParseFormat";
import duration from "dayjs/plugin/duration";
import { InputSelect } from "../../ui/input-select";
import { QuantityStepper } from "@/components/ui/quantity-stepper";
import { capitalizeFirstLetter, computeAmountForQuantity, computeOrderAmount } from "../other-orders/order-utils";
import { isEmpty } from "lodash";
import { INVENTORY_OPTS } from "@/app/constants";
import { Textarea } from "@/components/ui/textarea";
import { TInventoryList, TMembershipUserList, TTableOpts, TTableOptsData } from "./types";
import storage, { onStorageChange } from "@/lib/localforage";
import { HiSparkles } from "react-icons/hi2";
import { IoClose } from "react-icons/io5";
import clsx from "clsx";
import { combineOutTime, getEffectiveOutTime, getTableDuration } from "./time-utils";
import {
  calculateTableRate,
  getAvailableMembershipRewards,
  getPaidTableHours,
  getReservedMembershipRewards,
  getMemberRateLabel,
  hasSpecialMemberRate,
  getTableMembershipRewards,
  isWithinMemberPromoHours,
  MEMBERSHIP_USERS_STORAGE_KEY,
  normalizeMembershipUser,
} from "@/lib/membership-rewards";
import type { MembershipReward } from "@/lib/membership-rewards";
import { ChevronDownIcon, ChevronUpIcon, PlusIcon, XIcon } from "lucide-react";

dayjs.extend(duration);
dayjs.extend(customParseFormat);

interface IProps {
  setIsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  currentTable?: TTableOptsData;
  onConfirm: (data: TTableOptsData) => void | Promise<void>;
  withPayment?: boolean;
  /** Show the membership section for a finished (withPayment) session too. */
  withMembership?: boolean;
}

export default function TableEdit({
  setIsOpen,
  currentTable,
  onConfirm,
  withPayment = false,
  withMembership = !withPayment,
}: IProps) {
  const currentTime = dayjs().format("YYYY/MM/DD HH:mm:ss");
  const [state, setState] = React.useState({
    id: "",
    in: "",
    out: "",
    remarks: "",
    status: "",
    membership_user_id: "",
    membership_user_name: "",
    membership_rewards: [] as MembershipReward[],
    is_happy_hour: "",
    table_rates: "",
    hours: "",
    diff: {
      hours: 0,
      minutes: 0,
    },
    others: [
      {
        item: "",
        quantity: "1",
        amount: "",
        remarks: "",
        mop: "",
      },
    ],
    mop: [
      {
        label: "",
        amount: "",
        remarks: "",
      },
    ],
  });

  const [inventoryOpts, setInventoryOpts] = React.useState<TInventoryList>([]);
  const [membershipUsers, setMembershipUsers] = React.useState<TMembershipUserList>([]);
  const [activeTables, setActiveTables] = React.useState<TTableOpts>([]);
  const [saveError, setSaveError] = React.useState("");
  const [showMembershipSection, setShowMembershipSection] = React.useState(
    (withPayment && withMembership) ||
      Boolean(currentTable?.membership_user_id || getTableMembershipRewards(currentTable).length > 0),
  );

  React.useEffect(() => {
    const load = async () => {
      const data2 = ((await storage.getItem("inventory_list")) || INVENTORY_OPTS) as TInventoryList;
      setInventoryOpts(data2);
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

  const d = getTableDuration(state.in, state.out);
  const ref = React.useRef(false);
  const existingRewards = getTableMembershipRewards(currentTable);
  const isRewardsSettled = Boolean(currentTable?.membership_rewards_settled);
  const hasExistingDiscount = isRewardsSettled && existingRewards.includes("discount");
  const hasExistingFreeHour = isRewardsSettled && existingRewards.includes("free_hour");
  const hasExistingMembershipReward = isRewardsSettled;
  const normalizedMembershipUsers = React.useMemo(
    () => membershipUsers.map(normalizeMembershipUser),
    [membershipUsers],
  );
  const selectedMember = normalizedMembershipUsers.find(
    (user) => user.id === state.membership_user_id,
  );
  const reservedRewards = selectedMember
    ? getReservedMembershipRewards(selectedMember.id, activeTables, currentTable?.id)
    : { discounts: 0, freeHours: 0 };
  const availableRewards = selectedMember
    ? getAvailableMembershipRewards(selectedMember, reservedRewards)
    : null;
  const isMemberPromoRate =
    Boolean(state.membership_user_id) && isWithinMemberPromoHours(state.in, state.out);
  const paidHoursCount = getPaidTableHours(state.in, state.out, state.membership_rewards);
  // On a finished session the member can be removed again, so an empty selection must stay empty.
  const memberId =
    state.membership_user_id || (withPayment && withMembership ? "" : currentTable?.membership_user_id) || "";
  const memberName = memberId
    ? selectedMember?.name || state.membership_user_name || currentTable?.membership_user_name || ""
    : "";
  const isSpecialRate = hasSpecialMemberRate(memberId, memberName);
  const previewTableRate =
    state.out || state.is_happy_hour
      ? calculateTableRate({
          inValue: state.in,
          outValue: state.out,
          isHappyHour: state.is_happy_hour,
          membershipUserId: memberId,
          membershipUserName: memberName,
          rewards: state.membership_rewards,
        })
      : 0;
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

  const result = React.useMemo(() => {
    let $v = "";

    if (d.hours > 0) {
      $v = `${d.hours} hour${d.hours !== 1 ? "s" : ""}`;

      if (d.minutes !== 0) {
        $v = $v.concat(` and ${d.minutes} minute${d.minutes !== 1 ? "s" : ""}`);
      }
    } else {
      if (d.minutes !== 0) {
        $v = $v.concat(` ${d.minutes} minute${d.minutes !== 1 ? "s" : ""}`);
      }
    }

    return $v;
  }, [d]);

  React.useEffect(() => {
    if (ref.current) return;

    if (isEmpty(currentTable)) return;

    // @ts-expect-error
    setState((prevState) => ({
      ...prevState,
      in: currentTable?.in || currentTime,
      out:
        currentTable?.in && currentTable?.out
          ? getEffectiveOutTime(currentTable.in, currentTable.out).format("YYYY/MM/DD HH:mm:ss")
          : currentTable?.out,
      id: currentTable?.id,
      mop: currentTable?.mop,
      others: currentTable?.others,
      value: currentTable?.value,
      hours: currentTable?.hours,
      diff: currentTable?.diff,
      table_rates: currentTable?.table_rates,
      remarks: currentTable?.remarks,
      membership_user_id: currentTable?.membership_user_id || "",
      membership_user_name: currentTable?.membership_user_name || "",
      membership_rewards: getTableMembershipRewards(currentTable),
      is_happy_hour: currentTable?.is_happy_hour,
      status: currentTable?.status,
    }));

    ref.current = true;
  }, [currentTable, currentTime]);

  React.useEffect(() => {
    if (isEmpty(currentTable)) return;

    setState((prevState) => ({
      ...prevState,
      hours: result,
      diff: { hours: d.hours, minutes: d.minutes },
      table_rates: currentTable?.table_rates,
    }));
  }, [result]);

  React.useEffect(() => {
    if (withPayment) return;

    const t = setInterval(() => {
      setState((prevState) => {
        const newInTime = dayjs(prevState?.in).add(1, "second").format("YYYY/MM/DD HH:mm:ss");
        const newOutTime = dayjs(prevState?.out).add(1, "second").format("YYYY/MM/DD HH:mm:ss");

        return {
          ...prevState,
          in: newInTime,
          out: prevState?.out?.length > 0 ? newOutTime : prevState?.out,
        };
      });
    }, 1000);

    return () => {
      clearInterval(t);
    };
  }, []);

  const save = async () => {
    setSaveError("");

    const totalOthers = getTotalAmount(state?.others);
    const selectedRewards = state.membership_rewards;
    const $amt =
      state.out || state.is_happy_hour
        ? calculateTableRate({
            inValue: state.in,
            outValue: state.out,
            isHappyHour: state.is_happy_hour,
            membershipUserId: memberId,
            membershipUserName: memberName,
            rewards: selectedRewards,
          })
        : 0;
    const $amount = $amt > 0 || totalOthers > 0 ? `${($amt || 0) + (totalOthers || 0)}` : "";

    try {
      if (selectedRewards.length > 0 && !memberId) {
        setSaveError("Select a membership user before applying a reward.");
        return;
      }

      await onConfirm({
        ...state,
        membership_user_id: memberId,
        membership_user_name: memberName,
        membership_rewards: selectedRewards,
        membership_reward: selectedRewards[0],
        membership_rewards_settled: Boolean(currentTable?.membership_rewards_settled),
        amount: $amount,
        table_rates: `${$amt}`,
        id: state?.id || dayjs().format("YYYY/MM/DD HH:mm:ss.SSSS"),
        status: state?.status || "Active",
      });
    } catch (error) {
      console.error("Unable to save the table session.", error);
      setSaveError("Unable to save the session. Please try again.");
    }
  };

  const close = () => setIsOpen(false);

  return (
    <Modal
      size='lg'
      title={`${currentTable?.in ? "Edit" : "Time In ·"} ${currentTable?.label || "Table"}`}
      closeOnBackdrop={false}
      onClose={close}
      footer={<FormButtons saveLabel={currentTable?.in ? "Save" : "Time In"} onClose={close} onSave={() => void save()} />}
    >
        <div className='flex flex-col gap-3 flex-1'>
          <div className='space-y-3'>
            {withMembership && (
              <div
                className='rounded-md border p-3 cursor-pointer'
                onClick={() => setShowMembershipSection((visible) => !visible)}
              >
                <div className='flex items-center justify-between gap-2'>
                  <div className='flex flex-wrap items-center gap-2'>
                    <span className='font-semibold'>Membership</span>
                    {selectedMember && (
                      <>
                        <span className='rounded bg-muted px-2 py-0.5 text-sm font-semibold'>
                          {selectedMember.name}
                        </span>
                        <span
                          className={clsx("rounded px-2 py-0.5 text-sm font-semibold", {
                            "bg-accent text-accent-foreground": (availableRewards?.freeHours ?? 0) > 0,
                            "bg-slate-100 text-slate-600": (availableRewards?.freeHours ?? 0) <= 0,
                          })}
                        >
                          Remaining hours: {availableRewards?.freeHours ?? 0}
                        </span>
                      </>
                    )}
                    {(isSpecialRate || isMemberPromoRate) && (
                      <span className='rounded bg-accent px-2 py-0.5 text-sm font-semibold text-accent-foreground'>
                        {isSpecialRate ? "₱120/hr (all day)" : "₱120/hr (9AM–3PM)"}
                      </span>
                    )}
                  </div>
                  <Button
                    type='button'
                    variant='ghost'
                    aria-expanded={showMembershipSection}
                    className='cursor-pointer'
                  >
                    {showMembershipSection ? (
                      <ChevronUpIcon className='h-6 w-6' />
                    ) : (
                      <ChevronDownIcon className='h-6 w-6' />
                    )}
                  </Button>
                </div>
                {showMembershipSection && (
                  <div className='mt-2 space-y-2' onClick={(e) => e.stopPropagation()}>
                    <label className='block space-y-1'>
                      {/* <span className='font-semibold'>Membership user</span> */}
                      <InputSelect
                        value={state.membership_user_id}
                        options={membershipOptions}
                        placeholder='Select membership user'
                        searchPlaceholder='Search membership users...'
                        emptyMessage='No membership user found.'
                        allowCreate={false}
                        clearOnReselect
                        disabled={hasExistingMembershipReward}
                        onValueChange={(userId) => {
                          const member = membershipUsers.find((user) => user.id === userId);
                          setState((previous) => {
                            let nextOut = previous.out;
                            if (!withPayment && previous.membership_rewards.includes("free_hour") && !hasExistingFreeHour) {
                              if (previous.out && dayjs(previous.out).isValid()) {
                                const reduced = dayjs(previous.out).subtract(1, "hour");
                                nextOut =
                                  reduced.diff(dayjs(previous.in), "second") <= 0
                                    ? ""
                                    : reduced.format("YYYY/MM/DD HH:mm:ss");
                              }
                            }
                            return {
                              ...previous,
                              out: nextOut,
                              membership_user_id: member?.id || "",
                              membership_user_name: member?.name || "",
                              membership_rewards: [],
                            };
                          });
                        }}
                      />
                    </label>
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
                            {getMemberRateLabel(state.in, state.out, selectedMember.id, selectedMember.name)}
                          </span>
                        </div>
                        <div className='flex flex-wrap gap-2'>
                          <Button
                            type='button'
                            size='xl'
                            variant={state.membership_rewards.includes("discount") ? "default" : "outline"}
                            disabled={
                              hasExistingDiscount ||
                              (!state.membership_rewards.includes("discount") &&
                                (!availableRewards || availableRewards.discounts <= 0))
                            }
                            onClick={(e) => {
                              e.stopPropagation();
                              setState((previous) => {
                                const isSelected = previous.membership_rewards.includes("discount");
                                return {
                                  ...previous,
                                  membership_rewards: isSelected
                                    ? previous.membership_rewards.filter((reward) => reward !== "discount")
                                    : [...previous.membership_rewards, "discount"],
                                };
                              });
                            }}
                            className='cursor-pointer'
                          >
                            Discount ₱50
                          </Button>
                          <Button
                            type='button'
                            size='xl'
                            variant={state.membership_rewards.includes("free_hour") ? "default" : "outline"}
                            className='cursor-pointer'
                            disabled={
                              hasExistingFreeHour ||
                              (!state.membership_rewards.includes("free_hour") &&
                                (!availableRewards || availableRewards.freeHours <= 0))
                            }
                            onClick={(e) => {
                              e.stopPropagation();
                              setState((previous) => {
                                const isSelected = previous.membership_rewards.includes("free_hour");
                                let nextOut = previous.out;
                                if (withPayment) {
                                  // The session is over: the free hour comes off the bill, not onto the time.
                                } else if (!isSelected) {
                                  const baseOut =
                                    previous.out && dayjs(previous.out).isValid()
                                      ? dayjs(previous.out)
                                      : dayjs(previous.in);
                                  nextOut = baseOut.add(1, "hour").format("YYYY/MM/DD HH:mm:ss");
                                } else if (previous.out && dayjs(previous.out).isValid()) {
                                  const reduced = dayjs(previous.out).subtract(1, "hour");
                                  nextOut =
                                    reduced.diff(dayjs(previous.in), "second") <= 0
                                      ? ""
                                      : reduced.format("YYYY/MM/DD HH:mm:ss");
                                }
                                return {
                                  ...previous,
                                  out: nextOut,
                                  membership_rewards: isSelected
                                    ? previous.membership_rewards.filter((reward) => reward !== "free_hour")
                                    : [...previous.membership_rewards, "free_hour"],
                                };
                              });
                            }}
                          >
                            Free 1 hour
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className='grid gap-4 md:grid-cols-2'>
          <div className='space-y-2'>
            <div className='font-semibold'>Time in</div>

            <Input
              type='time'
              step='1'
              value={dayjs(state?.in).format("HH:mm:ss")}
              className='h-14 !text-3xl appearance-none bg-muted font-bold [&::-webkit-calendar-picker-indicator]:hidden [&::-webkit-calendar-picker-indicator]:appearance-none'
              onChange={(e) =>
                setState((prevState) => ({
                  ...prevState,
                  in: `${dayjs(prevState.in).format("YYYY/MM/DD")} ${e.target.value}`,
                }))
              }
            />

            <div className='flex flex-wrap gap-2'>
              <Button
                className='flex-1 cursor-pointer px-2'
                onClick={() => {
                  setState((prevState) => {
                    const newTime = dayjs(prevState?.in).add(2, "minute").format("YYYY/MM/DD HH:mm:ss");
                    const newOut = dayjs(prevState?.out).add(2, "minute").format("YYYY/MM/DD HH:mm:ss");

                    return {
                      ...prevState,
                      in: newTime,
                      out: prevState?.out && prevState?.out?.length > 0 ? newOut : prevState?.out,
                    };
                  });
                }}
              >
                +2 min
              </Button>
              <Button
                className='flex-1 cursor-pointer px-2'
                onClick={() => {
                  setState((prevState) => {
                    const newTime = dayjs(prevState?.in).add(3, "minute").format("YYYY/MM/DD HH:mm:ss");
                    const newOut = dayjs(prevState?.out).add(3, "minute").format("YYYY/MM/DD HH:mm:ss");

                    return {
                      ...prevState,
                      in: newTime,
                      out: prevState?.out && prevState?.out?.length > 0 ? newOut : prevState?.out,
                    };
                  });
                }}
              >
                +3 min
              </Button>
              <Button
                className='flex-1 cursor-pointer px-2'
                onClick={() => {
                  setState((prevState) => {
                    const newTime = dayjs(prevState?.in).add(5, "minute").format("YYYY/MM/DD HH:mm:ss");
                    const newOut = dayjs(prevState?.out).add(5, "minute").format("YYYY/MM/DD HH:mm:ss");

                    return {
                      ...prevState,
                      in: newTime,
                      out: prevState?.out && prevState?.out?.length > 0 ? newOut : prevState?.out,
                    };
                  });
                }}
              >
                +5 min
              </Button>
              <Button
                aria-pressed={Boolean(state?.is_happy_hour)}
                className={cn(
                  "cursor-pointer px-2 font-semibold text-white hover:brightness-105",
                  // The same gold as Tournament in the menu.
                  "bg-[linear-gradient(105deg,#e6b000_0%,#f7c800_40%,#ffd700_68%,#fff6b8_82%,#ffd700_94%)] text-shadow-[0_1px_2px_#6b4700,0_0_3px_#8a5f00]",
                  state?.is_happy_hour && "ring-2 ring-foreground",
                )}
                onClick={() => {
                  setState((prevState) => {
                    const newTime = !state?.is_happy_hour
                      ? dayjs().set("hour", 8).set("minute", 0).set("second", 0).format("YYYY/MM/DD HH:mm:ss")
                      : dayjs().format("YYYY/MM/DD HH:mm:ss");
                    const newOut = !state?.is_happy_hour
                      ? dayjs()
                          .set("hour", 15)
                          .set("minute", 0)
                          .set("second", 0)
                          .format("YYYY/MM/DD HH:mm:ss")
                      : "";

                    return {
                      ...prevState,
                      in: newTime,
                      out: newOut,
                      is_happy_hour: !state?.is_happy_hour,
                    };
                  });
                }}
              >
                <HiSparkles />
                <div>Happy hour</div>
                {state?.is_happy_hour && <IoClose />}
              </Button>
            </div>
          </div>

          <div className='space-y-2'>
            <div className='font-semibold'>Time out</div>

            <Input
              type='time'
              step='1'
              value={dayjs(state?.out).format("HH:mm:ss")}
              onChange={(e) =>
                setState((prevState) => ({
                  ...prevState,
                  out: combineOutTime(prevState.in, e.target.value),
                }))
              }
              className='h-14 !text-3xl appearance-none bg-muted font-bold [&::-webkit-calendar-picker-indicator]:hidden [&::-webkit-calendar-picker-indicator]:appearance-none'
            />

            <div className='flex flex-wrap gap-2'>
              <Button
                className='flex-1 cursor-pointer px-2'
                onClick={() => {
                  setState((prevState) => {
                    const freeHours = prevState.membership_rewards.includes("free_hour") ? 1 : 0;
                    const newTime = dayjs(prevState?.in)
                      .add(1 + freeHours, "hour")
                      .format("YYYY/MM/DD HH:mm:ss");

                    return {
                      ...prevState,
                      out: newTime,
                    };
                  });
                }}
              >
                1 hour
              </Button>
              <Button
                className='flex-1 cursor-pointer px-2'
                onClick={() => {
                  setState((prevState) => {
                    const freeHours = prevState.membership_rewards.includes("free_hour") ? 1 : 0;
                    const newTime = dayjs(prevState?.in)
                      .add(2 + freeHours, "hour")
                      .format("YYYY/MM/DD HH:mm:ss");

                    return {
                      ...prevState,
                      out: newTime,
                    };
                  });
                }}
              >
                2 hours
              </Button>
              <Button
                className='flex-1 cursor-pointer px-2'
                onClick={() => {
                  setState((prevState) => {
                    const freeHours = prevState.membership_rewards.includes("free_hour") ? 1 : 0;
                    const newTime = dayjs(prevState?.in)
                      .add(3 + freeHours, "hour")
                      .format("YYYY/MM/DD HH:mm:ss");

                    return {
                      ...prevState,
                      out: newTime,
                    };
                  });
                }}
              >
                3 hours
              </Button>
            </div>
            <div className='flex flex-wrap gap-2'>
              <Button
                className='flex-1 cursor-pointer px-2'
                onClick={() => {
                  setState((prevState) => {
                    const newTime = dayjs(prevState?.out).add(2, "minute").format("YYYY/MM/DD HH:mm:ss");

                    return {
                      ...prevState,
                      out: newTime,
                    };
                  });
                }}
              >
                +2 min
              </Button>
              <Button
                className='flex-1 cursor-pointer px-2'
                onClick={() => {
                  setState((prevState) => {
                    const newTime = dayjs(prevState?.out).add(3, "minute").format("YYYY/MM/DD HH:mm:ss");

                    return {
                      ...prevState,
                      out: newTime,
                    };
                  });
                }}
              >
                +3 min
              </Button>
              <Button
                className='flex-1 cursor-pointer px-2'
                onClick={() => {
                  setState((prevState) => {
                    const newTime = dayjs(prevState?.out).add(5, "minute").format("YYYY/MM/DD HH:mm:ss");

                    return {
                      ...prevState,
                      out: newTime,
                    };
                  });
                }}
              >
                +5 min
              </Button>
              <Button
                className='flex-1 cursor-pointer px-2'
                onClick={() => {
                  setState((prevState) => {
                    const newTime = dayjs(prevState?.out ? prevState?.out : prevState?.in)
                      .add(30, "minute")
                      .format("YYYY/MM/DD HH:mm:ss");

                    return {
                      ...prevState,
                      out: newTime,
                    };
                  });
                }}
              >
                +30 min
              </Button>
            </div>
          </div>
        </div>
        </div>

        <div className='py-4'>
          <hr />
        </div>

        <div className='space-y-3'>
          <div className='space-y-1'>
            <div className='font-semibold'>Food, drinks and others</div>

            <div className='space-y-2'>
              {state?.others?.map((item, key) => {
                // A paid order is locked so its payment always matches what was ordered.
                const isPaid = !withPayment && Boolean(item?.mop);
                return (
                  <div className='flex items-center gap-2' key={key}>
                    <InputSelect
                      disabled={isPaid}
                      className='min-w-0 flex-1'
                      value={item?.item}
                      options={inventoryOpts}
                      onAddClick={async (add) => {
                        const v = [
                          ...(inventoryOpts || []),
                          {
                            id: dayjs().format("YYYY/MM/DD HH:mm:ss.SSSS"),
                            label: capitalizeFirstLetter(add),
                            value: dayjs().format("YYYY/MM/DD HH:mm:ss.SSSS"),
                          },
                        ];

                        await storage.setItem("inventory_list", v);
                        setInventoryOpts(v);
                      }}
                      onValueChange={(v) => {
                        // @ts-expect-error
                        setState((prevState) => ({
                          ...prevState,
                          others: prevState?.others?.map((x, y) => {
                            if (y === key) {
                              const quantity = x?.quantity || "1";
                              return {
                                ...x,
                                item: inventoryOpts?.find((option) => option?.value === v)?.label,
                                quantity,
                                amount: computeOrderAmount(inventoryOpts, v, quantity, x?.amount || ""),
                              };
                            }

                            return x;
                          }),
                        }));
                      }}
                    />
                    <QuantityStepper
                      disabled={isPaid}
                      value={item?.quantity}
                      onChange={(quantity) => {
                        setState((prevState) => ({
                          ...prevState,
                          others: prevState.others.map((other, index) =>
                            index === key
                              ? {
                                  ...other,
                                  quantity,
                                  amount: computeAmountForQuantity(
                                    inventoryOpts,
                                    other.item,
                                    other.quantity || "1",
                                    quantity,
                                    other.amount,
                                  ),
                                }
                              : other,
                          ),
                        }));
                      }}
                    />
                    <Input
                      placeholder='Amount'
                      aria-label='Amount'
                      className='w-24 shrink-0'
                      disabled={isPaid}
                      type='number'
                      value={item?.amount}
                      onChange={(v) => {
                        setState((prevState) => ({
                          ...prevState,
                          others: prevState?.others?.map((x, y) => {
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
                    {!withPayment && (
                      <Payment
                        mop={item?.mop || ""}
                        readOnly={parseAmount(item?.amount) <= 0}
                        className={cn({ "opacity-50": parseAmount(item?.amount) <= 0 })}
                        onPayClick={(mop) => {
                          setState((prevState) => ({
                            ...prevState,
                            others: prevState.others.map((other, index) => (index === key ? { ...other, mop } : other)),
                          }));
                        }}
                      />
                    )}
                    {state?.others?.length === key + 1 && (
                      <Button
                        size={"xl"}
                        aria-label='Add item'
                        className='w-[44px] shrink-0 cursor-pointer'
                        onClick={() => {
                          setState((prevState) => ({
                            ...prevState,
                            others: [
                              ...prevState?.others,
                              {
                                item: "",
                                quantity: "1",
                                amount: "",
                                remarks: "",
                                mop: "",
                              },
                            ],
                          }));
                        }}
                      >
                        <PlusIcon className='size-5' />
                      </Button>
                    )}
                    {state?.others?.length !== key + 1 && (
                      <Button
                        size={"xl"}
                        variant='destructive'
                        aria-label='Remove item'
                        disabled={isPaid}
                        className='w-[44px] shrink-0 cursor-pointer'
                        onClick={() => {
                          setState((prevState) => ({
                            ...prevState,
                            others: prevState?.others?.filter((x, y) => y !== key),
                          }));
                        }}
                      >
                        <XIcon className='size-5' />
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className='space-y-1'>
            <div className='font-semibold'>Remarks</div>
            <div className='flex-1'>
              <Textarea
                aria-label='Remarks'
                className='w-full'
                value={state?.remarks}
                onChange={(v) => {
                  setState((prevState) => ({
                    ...prevState,
                    remarks: v.target.value,
                  }));
                }}
              />
            </div>
          </div>
        </div>
        <div className='mt-4 space-y-1 rounded-lg bg-muted px-3 py-2'>
          <div className='flex flex-wrap items-center gap-2'>
            <div className='w-24 font-semibold'>Total time</div>
            <div className=''>
              {result.trim() || "Open time (no time out yet)"}
              {state.membership_rewards.includes("free_hour") && (
                <span className='ml-2 text-sm font-semibold text-amber-700'>
                  (includes 1 free hour · {paidHoursCount} paid hr{paidHoursCount === 1 ? "" : "s"})
                </span>
              )}
            </div>
          </div>
          {withPayment && (state.out || state.is_happy_hour) && (
            <div className='flex flex-wrap items-center gap-2'>
              <div className='w-24 font-semibold'>Table rate</div>
              <div className='font-bold'>{peso(previewTableRate)}</div>
            </div>
          )}
        </div>

        <FormError>{saveError}</FormError>
    </Modal>
  );
}
