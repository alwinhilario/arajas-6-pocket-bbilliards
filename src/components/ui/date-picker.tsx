"use client";

import * as React from "react";

import { Button } from "./button";
import { Calendar } from "./calendar";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";
import dayjs from "dayjs";
import clsx from "clsx";

interface IProps {
  value?: Date;
  onChange?: (date: Date | undefined) => void;
  className?: string;
  buttonProps?: React.ComponentProps<typeof Button>;
}

export function DatePicker({ value, onChange, className, buttonProps = {} }: IProps) {
  const [internalDate, setInternalDate] = React.useState<Date | undefined>(value);
  const [open, setOpen] = React.useState(false);

  const date = value !== undefined ? value : internalDate;

  const handleSelect = (selectedDate: Date | undefined) => {
    if (value === undefined) {
      setInternalDate(selectedDate);
    }
    onChange?.(selectedDate);
    if (selectedDate) {
      setOpen(false);
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            type='button'
            variant='outline'
            id='date-picker-simple'
            className={clsx("w-full justify-start font-normal", className)}
            {...buttonProps}
          >
            {date ? dayjs(date).format("MMM DD, YYYY") : <span>Pick a date</span>}
          </Button>
        }
      />
      <PopoverContent className='w-auto p-0' align='start'>
        <Calendar mode='single' selected={date} onSelect={handleSelect} defaultMonth={date} />
      </PopoverContent>
    </Popover>
  );
}
