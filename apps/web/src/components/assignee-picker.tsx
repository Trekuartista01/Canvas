import { X } from "lucide-react";
import { useMemo, useState } from "react";

type Person = { userId: string; name: string; email?: string | null };

const MATCHES_SHOWN = 8;

/**
 * Several people for one task: the chosen ones as chips, and a search box
 * that offers the rest. Enter picks the first match.
 */
export function AssigneePicker({
  members,
  value,
  onChange,
}: {
  members: Person[];
  value: string[];
  onChange: (ids: string[]) => void;
}) {
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const chosen = value
    .map((id) => members.find((m) => m.userId === id))
    .filter((m): m is Person => Boolean(m));

  const matches = useMemo(() => {
    const q = search.trim().toLowerCase();
    return members
      .filter((m) => !value.includes(m.userId))
      .filter((m) => !q || m.name.toLowerCase().includes(q) || m.email?.toLowerCase().includes(q))
      .slice(0, MATCHES_SHOWN);
  }, [members, value, search]);

  function add(userId: string) {
    onChange([...value, userId]);
    setSearch("");
  }

  return (
    <div className="space-y-1.5" data-testid="assignee-picker">
      {chosen.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label="Assigned to">
          {chosen.map((m) => (
            <li
              key={m.userId}
              className="bg-primary/10 text-foreground flex items-center gap-1 rounded-full py-0.5 pr-1 pl-2.5 text-sm"
            >
              {m.name}
              <button
                type="button"
                aria-label={`Remove ${m.name}`}
                className="hover:bg-primary/20 rounded-full p-0.5"
                onClick={() => onChange(value.filter((id) => id !== m.userId))}
              >
                <X className="h-3.5 w-3.5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="relative">
        <input
          aria-label="Assign to"
          placeholder={chosen.length > 0 ? "Add another person…" : "Assign to…"}
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && open && matches[0]) {
              e.preventDefault();
              add(matches[0].userId);
              // Typing opens it again; closed, it doesn't cover the buttons below.
              setOpen(false);
            }
            if (e.key === "Escape") setOpen(false);
          }}
          className="border-border bg-background h-10 w-full rounded-md border px-2 text-sm"
        />
        {open && matches.length > 0 && (
          <ul
            role="listbox"
            className="border-border bg-card absolute z-20 mt-1 max-h-60 w-full overflow-y-auto rounded-md border py-1 shadow-lg"
          >
            {matches.map((m) => (
              <li key={m.userId} role="option" aria-selected={false}>
                <button
                  type="button"
                  // Before the input's blur closes the list.
                  onMouseDown={(e) => {
                    e.preventDefault();
                    add(m.userId);
                  }}
                  className="hover:bg-muted w-full px-3 py-1.5 text-left text-sm"
                >
                  {m.name}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
