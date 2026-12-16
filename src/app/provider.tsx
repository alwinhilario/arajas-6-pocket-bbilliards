"use client";

import dayjs from "dayjs";
import React from "react";
import isSameOrAfter from "dayjs/plugin/isSameOrAfter";

dayjs.extend(isSameOrAfter);
interface TState {
  date: {
    date_from: Date;
    date_to: Date;
  };
}

interface IContextProps {
  value: TState;
  setValue: React.Dispatch<React.SetStateAction<TState>>;
}

interface IProviderProps {
  children: React.ReactNode;
}

export const DAILY_RESET_HOUR = 11;

export const getSessionDateRange = (now = dayjs()) => {
  const todayReset = now.hour(DAILY_RESET_HOUR).minute(0).second(0).millisecond(0);
  const isPastOrEqualReset = now.isSameOrAfter(todayReset, "second");

  return {
    date_from: isPastOrEqualReset ? todayReset : todayReset.subtract(1, "day"),
    date_to: isPastOrEqualReset ? todayReset.add(1, "day") : todayReset,
  };
};

const STATE = {
  date: {
    date_from: dayjs().set("hour", DAILY_RESET_HOUR).set("minute", 0).set("second", 0),
    date_to: dayjs().add(1, "day").set("hour", DAILY_RESET_HOUR).set("minute", 0).set("second", 0),
  },
};
export const SESSION_CONTEXT = React.createContext<IContextProps>(STATE);

export const SessionProvider = ({ children }: IProviderProps) => {
  const [value, setValue] = React.useState<TState>(STATE);
  const [sessionRange, setSessionRange] = React.useState(() => getSessionDateRange());

  React.useEffect(() => {
    const syncSessionWindow = () => {
      const nextRange = getSessionDateRange();
      setSessionRange((prevRange) =>
        prevRange.date_from.isSame(nextRange.date_from, "second") &&
        prevRange.date_to.isSame(nextRange.date_to, "second")
          ? prevRange
          : nextRange,
      );
    };

    syncSessionWindow();
    const interval = window.setInterval(syncSessionWindow, 30_000);
    window.addEventListener("focus", syncSessionWindow);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", syncSessionWindow);
    };
  }, []);

  const $v = React.useMemo(() => {
    return {
      ...value,
      date: {
        date_from: sessionRange.date_from,
        date_to: sessionRange.date_to,
      },
    };
  }, [value, sessionRange]);

  return (
    <SESSION_CONTEXT.Provider
      value={{
        value: $v,
        setValue,
      }}
    >
      {children}
    </SESSION_CONTEXT.Provider>
  );
};
