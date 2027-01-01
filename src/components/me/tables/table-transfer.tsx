import React from "react";
import { Button } from "../../ui/button";
import { Modal } from "../shared/modal";
import { useReservations } from "./table-reserve";
import { TTableOpts, TTableOptsData } from "./types";
import { isEmpty } from "lodash";

interface IProps {
  data: TTableOptsData;
  tables: TTableOpts;
  setIsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  onConfirm: (arg: TTableOptsData) => void;
}

export default function TableTransfer({ data, setIsOpen, onConfirm, tables }: IProps) {
  const [state, setState] = React.useState<{ selectedTable: TTableOptsData }>({
    selectedTable: {},
  });

  const reservations = useReservations();
  const close = () => setIsOpen(false);

  return (
    <Modal
      size='sm'
      title={`Transfer ${data?.label}`}
      description='Choose a free table. The time and orders move with it.'
      onClose={close}
      footer={
        <>
          <Button size='xl' variant='outline' className='cursor-pointer' onClick={close}>
            Cancel
          </Button>
          <Button
            size='xl'
            className='cursor-pointer font-semibold'
            disabled={isEmpty(state?.selectedTable)}
            onClick={() => onConfirm(state?.selectedTable)}
          >
            Transfer
          </Button>
        </>
      }
    >
      <div className='grid grid-cols-3 gap-2'>
        {tables
          ?.filter((item) => item?.value !== "table_7" && item?.value !== data?.value)
          .map((item) => {
            const isOccupied = item?.in?.length > 0 || item?.out?.length > 0;
            const reservedFor = reservations[item?.value];
            const isSelected = state?.selectedTable?.value === item?.value;
            return (
              <Button
                key={item.value}
                variant={isSelected ? "default" : "outline"}
                aria-pressed={isSelected}
                disabled={isOccupied}
                className='h-20 cursor-pointer flex-col text-base font-semibold'
                onClick={() => setState({ selectedTable: item })}
              >
                {item.label}
                {isOccupied && <span className='text-sm font-normal'>In use</span>}
                {!isOccupied && reservedFor && (
                  <span className='max-w-full truncate text-sm font-normal'>For {reservedFor}</span>
                )}
              </Button>
            );
          })}
      </div>
    </Modal>
  );
}
