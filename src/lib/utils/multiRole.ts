import type { User } from '@/lib/api/services/auth';

/**
 * Whether a user has access to a given consortium -- checking not just
 * their CURRENTLY ACTIVE role's consortia (user.consortia), but also every
 * other role assignment they hold, active or not.
 *
 * A multi-role user's `consortia` column only ever reflects whichever role
 * is switched on right now (see switchActiveRole on the backend), so
 * matching on that alone misses them whenever a different role of theirs
 * happens to be active -- they'd silently disappear from a consortium's
 * user picker (Assign Action, New Meeting, etc.) even though they still
 * hold a role for it. Always use this helper instead of reading
 * `user.consortia` directly when deciding whether a user belongs to a
 * consortium for selection purposes.
 */
export function userBelongsToConsortium(
  user: Pick<User, 'consortia' | 'roleAssignments'>,
  consortiumId: string
): boolean {
  if (!consortiumId) return false;
  const inActiveConsortium = Array.isArray(user.consortia) && user.consortia.includes(consortiumId);
  if (inActiveConsortium) return true;
  return (user.roleAssignments || []).some((a) => (a.consortia || []).some((c) => c.id === consortiumId));
}

/** Same as userBelongsToConsortium, but true if the user has access to ANY
 *  of the given consortia. */
export function userBelongsToAnyConsortium(
  user: Pick<User, 'consortia' | 'roleAssignments'>,
  consortiumIds: string[]
): boolean {
  return consortiumIds.some((id) => userBelongsToConsortium(user, id));
}
