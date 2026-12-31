"use client";

import * as React from "react";
import { ChevronDownIcon, ChevronUpIcon } from "lucide-react";

import { cn, convertCurrency, parseAmount } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";

export type InputSelectOption = {
  label: string;
  value: string;
  amount?: number | string;
};

type InputSelectProps = Omit<React.ComponentProps<"input">, "value" | "defaultValue" | "onChange"> & {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  options?: InputSelectOption[];
  placeholder?: string;
  searchPlaceholder?: string;
  emptyMessage?: string;
  allowCreate?: boolean;
  clearOnReselect?: boolean;
  className?: string;
  onAddClick?: (arg: string) => void;
};

function InputSelect({
  value: valueProp,
  defaultValue = "",
  onValueChange,
  onAddClick,
  options = [],
  placeholder = "Select a product",
  searchPlaceholder = "Search or add new...",
  emptyMessage = "No option found.",
  allowCreate = true,
  clearOnReselect = false,
  className,
  disabled,
  ...inputProps
}: InputSelectProps) {
  const [open, setOpen] = React.useState(false);
  const [search, setSearch] = React.useState("");
  const [uncontrolledValue, setUncontrolledValue] = React.useState(defaultValue);
  const value = valueProp ?? uncontrolledValue;

  const setValue = React.useCallback(
    (nextValue: string) => {
      if (valueProp === undefined) {
        setUncontrolledValue(nextValue);
      }
      onValueChange?.(nextValue);
    },
    [onValueChange, valueProp],
  );

  const onReset = () => {
    setSearch("");
  };

  const handleOpenChange = React.useCallback(
    (nextOpen: boolean) => {
      setOpen(nextOpen);
      if (nextOpen) {
        const selected = options.find((opt) => opt.value === value);
        // setSearch(selected ? selected.label : value);
      }
    },
    [value, options],
  );

  const handleSelect = React.useCallback(
    (selectedValue: string) => {
      setValue(clearOnReselect && selectedValue === value ? "" : selectedValue);
      setOpen(false);
    },
    [clearOnReselect, setValue, value],
  );

  const filteredOptions = React.useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return options;

    return options.filter(
      (option) => option.label.toLowerCase().includes(query) || option.value.toLowerCase().includes(query),
    );
  }, [options, search]);

  const showCreate =
    allowCreate &&
    search.trim().length > 0 &&
    !options.some(
      (option) =>
        option.label.toLowerCase() === search.trim().toLowerCase() ||
        option.value.toLowerCase() === search.trim().toLowerCase(),
    );

  const selectedOption = React.useMemo(() => options.find((opt) => opt.value === value), [options, value]);
  const displayValue = selectedOption ? selectedOption.label : value;

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger
        disabled={disabled}
        id={inputProps.id}
        aria-label={inputProps["aria-label"]}
        className={cn(
          "flex h-[44px] w-full min-w-0 cursor-pointer items-center gap-2 rounded-md border border-input bg-card px-2.5 text-left text-base outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50",
          className,
        )}
      >
        <span className={cn("flex-1 truncate capitalize", !displayValue && "text-muted-foreground")}>
          {displayValue || placeholder}
        </span>
        {open ? (
          <ChevronUpIcon className='size-4 shrink-0 opacity-50' />
        ) : (
          <ChevronDownIcon className='size-4 shrink-0 opacity-50' />
        )}
      </PopoverTrigger>

      <PopoverContent
        data-slot='combobox-content'
        className='w-auto min-w-(--anchor-width) max-w-[min(32rem,calc(100vw-2rem))] p-1'
        align='start'
        // Tapping opens the list without focusing search, so the on-screen keyboard stays closed.
        initialFocus={(openType) => openType === "keyboard"}
      >
        {/* Pass value="" to stop cmdk from auto-selecting & scrolling list items */}
        <Command shouldFilter={false} value=''>
          <CommandInput
            className='capitalize !h-12 text-[16px]'
            placeholder={searchPlaceholder}
            value={search}
            onValueChange={setSearch}
            onReset={onReset}
          />
          <CommandList className='max-h-[300px] overflow-y-auto'>
            <CommandEmpty>{emptyMessage}</CommandEmpty>
            <CommandGroup>
              {/* <CommandItem
                value={""}
                onSelect={() => {
                  setSearch("");
                  handleSelect("");
                }}
                className='capitalize cursor-pointer'
              >
                - Select -
              </CommandItem> */}
              {filteredOptions.map((option) => (
                <CommandItem
                  key={option.value}
                  value={option.value}
                  data-checked={value === option.value}
                  onSelect={() => {
                    handleSelect(option.value);
                    setSearch("");
                  }}
                  className='flex items-center justify-between gap-4 py-2 px-3 text-base leading-snug data-[checked=true]:bg-muted data-[checked=true]:font-bold [&>svg]:hidden'
                >
                  <span className='min-w-0 flex-1'>{option.label}</span>
                  {parseAmount(option.amount) > 0 && (
                    <span className='shrink-0 whitespace-nowrap text-base text-muted-foreground'>
                      {convertCurrency(parseAmount(option.amount))}
                    </span>
                  )}
                </CommandItem>
              ))}
              {showCreate && (
                <CommandItem
                  value={search}
                  onSelect={() => {
                    handleSelect(search.trim());
                    if (typeof onAddClick === "function") onAddClick(search.trim());
                  }}
                  className='capitalize'
                >
                  Add &quot;{search.trim()}&quot;
                </CommandItem>
              )}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

export { InputSelect };
