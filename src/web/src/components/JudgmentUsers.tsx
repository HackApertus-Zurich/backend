import { Ui } from "@/lib/ui-language";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export type JudgmentUser = { name: string; status: "viewed" | "edited" | "approved" };

function Initials({ user }: { user: JudgmentUser }) {
  const initials = user.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => Array.from(word)[0])
    .join("")
    .toUpperCase();
  return (
    <span className="judgment-user" data-status={<Ui>{user.status}</Ui>} aria-hidden="true">
      {initials}
    </span>
  );
}

export function JudgmentUserList({ users }: { users: JudgmentUser[] }) {
  return (
    <ul aria-label="Judgment users" className="max-h-64 space-y-2 overflow-y-auto">
      {users.map((user) => (
        <li key={user.name} className="flex items-center gap-2 text-xs">
          <Initials user={user} />
          <span className="min-w-0 flex-1 break-words font-medium">{user.name}</span>
          <span className="capitalize text-muted-foreground">{user.status}</span>
        </li>
      ))}
    </ul>
  );
}

export function JudgmentUsers({
  users,
  compact = false,
}: {
  users?: JudgmentUser[] | null | undefined;
  compact?: boolean;
}) {
  if (!users?.length) {
    return (
      <span className="text-xs text-muted-foreground">
        {users && compact ? "—" : <Ui>{users ? "No readers recorded" : "History unavailable"}</Ui>}
      </span>
    );
  }
  const visibleCount = compact ? 2 : 5;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="judgment-user-trigger"
          aria-label={`Show judgment users (${users.length})`}
          onClick={(event) => event.stopPropagation()}
        >
          {users.slice(0, visibleCount).map((user) => (
            <Initials key={user.name} user={user} />
          ))}
          {users.length > visibleCount && (
            <span className="judgment-user-more">+{users.length - visibleCount}</span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-60" onClick={(event) => event.stopPropagation()}>
        <JudgmentUserList users={users} />
      </PopoverContent>
    </Popover>
  );
}
