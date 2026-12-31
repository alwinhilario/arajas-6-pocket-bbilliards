import React from "react";
import { Trash2 } from "lucide-react";
import { NAME_OPTS } from "@/app/constants";
import { Button } from "@/components/ui/button";
import storage, { onStorageChange, updateStorageItem } from "@/lib/localforage";
import { ConfirmModal } from "../shared/modal";
import { EmptyState, SearchInput, Section } from "../shared/section";
import type { TOptions } from "../tables/types";

export default function NameList() {
  const [names, setNames] = React.useState<TOptions>([]);
  const [search, setSearch] = React.useState("");
  const [deleting, setDeleting] = React.useState<TOptions[number] | null>(null);

  React.useEffect(() => {
    const load = async () => setNames((await storage.getItem<TOptions>("name_list")) || NAME_OPTS);
    void load();
    return onStorageChange("name_list", () => void load());
  }, []);

  const query = search.trim().toLowerCase();
  const visible = names.filter((name) => (name.label || "").toLowerCase().includes(query));

  return (
    <Section
      title={`Players (${names.length})`}
      description='Names you can choose when adding an order. New names are added there.'
      action={<SearchInput label='Search name' value={search} onChange={setSearch} />}
    >
      {visible.length > 0 ? (
        <ul className='grid gap-2 sm:grid-cols-2 lg:grid-cols-3'>
          {visible.map((name) => (
            <li key={name.id} className='flex items-center justify-between gap-2 rounded-md border py-1 pr-1 pl-3'>
              <span className='min-w-0 font-semibold break-words'>{name.label || "No name"}</span>
              <Button
                variant='ghost'
                size='icon-xl'
                className='cursor-pointer text-destructive'
                aria-label={`Delete ${name.label}`}
                onClick={() => setDeleting(name)}
              >
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState>{query ? "No name matches your search." : "No players yet."}</EmptyState>
      )}

      {deleting && (
        <ConfirmModal
          title={`Delete ${deleting.label}?`}
          onConfirm={() =>
            updateStorageItem<TOptions>(
              "name_list",
              (current) => current.filter((name) => name?.id !== deleting.id),
              NAME_OPTS,
            )
          }
          onClose={() => setDeleting(null)}
        >
          Past orders keep the name. It is only taken off the list of choices.
        </ConfirmModal>
      )}
    </Section>
  );
}
