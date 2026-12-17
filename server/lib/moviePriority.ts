export type RequestPriority = 'unspecified' | 'primary' | 'secondary';
type Resolution = 'standard' | '4k';
export interface MoviePriority {
  primary: Resolution;
  secondary: Resolution | null;
}
interface Candidate {
  isDefault: boolean;
  is4k: boolean;
  requestPriority?: string;
}

export function validPriorities(servers: Candidate[]): boolean {
  const roles = new Set<string>();
  const categories = new Set<boolean>();
  for (const { requestPriority: role, is4k, isDefault } of servers) {
    if (role === undefined || role === 'unspecified') continue;
    if (
      (role !== 'primary' && role !== 'secondary') ||
      isDefault !== true ||
      typeof is4k !== 'boolean' ||
      roles.has(role) ||
      categories.has(is4k)
    )
      return false;
    roles.add(role);
    categories.add(is4k);
  }
  return true;
}

// A normal default change clears the old default. Never demote a ranked server implicitly.
export function validPriorityEdit(others: Candidate[], candidate: Candidate) {
  return (
    validPriorities([...others, candidate]) &&
    !others.some(
      (s) =>
        candidate.isDefault &&
        s.is4k === candidate.is4k &&
        s.isDefault &&
        (s.requestPriority === 'primary' || s.requestPriority === 'secondary')
    )
  );
}

export function moviePriority(servers: Candidate[]): MoviePriority | null {
  if (servers.length < 2 || !validPriorities(servers)) return null;
  const primary = servers.find((s) => s.requestPriority === 'primary');
  if (!primary) return null;
  const secondary = servers.find((s) => s.requestPriority === 'secondary');
  return {
    primary: primary.is4k ? '4k' : 'standard',
    secondary: secondary ? (secondary.is4k ? '4k' : 'standard') : null,
  };
}
