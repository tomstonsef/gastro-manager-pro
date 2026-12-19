export type MembershipLocationSource = {
  locationId?: string | null;
  locations?: { locationId: string; location?: { id?: string; name: string } | null }[] | null;
};

export type AssignedLocation = { id: string; name: string };

/** Join-table rows win; otherwise fall back to the primary Membership.locationId. */
export function assignedLocationIds(membership: MembershipLocationSource): string[] {
  const fromJoin = uniqueIds((membership.locations ?? []).map((row) => row.locationId));
  if (fromJoin.length > 0) return fromJoin;
  return membership.locationId ? [membership.locationId] : [];
}

export function assignedLocations(
  membership: MembershipLocationSource,
  fallbackName = "Bez lokacije",
): AssignedLocation[] {
  const fromJoin = (membership.locations ?? []).flatMap((row) => {
    const id = row.location?.id || row.locationId;
    const name = row.location?.name;
    return id ? [{ id, name: name || fallbackName }] : [];
  });
  if (fromJoin.length > 0) {
    const seen = new Set<string>();
    return fromJoin.filter((item) => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
  }
  return membership.locationId ? [{ id: membership.locationId, name: fallbackName }] : [];
}

export function assignedToLocation(membership: MembershipLocationSource, locationId: string): boolean {
  return assignedLocationIds(membership).includes(locationId);
}

export function overlapsLocations(membership: MembershipLocationSource, locationIds: string[]): boolean {
  if (locationIds.length === 0) return false;
  const assigned = assignedLocationIds(membership);
  return assigned.some((id) => locationIds.includes(id));
}

export function uniqueIds(values: Array<string | null | undefined>): string[] {
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const value of values) {
    const id = typeof value === "string" ? value.trim() : "";
    if (!id || seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  return ids;
}

/** Prefer locationIds when present; otherwise keep a single locationId for older clients. */
export function resolveLocationIds(input: { locationIds?: string[] | null; locationId?: string | null }): string[] {
  const fromList = uniqueIds(input.locationIds ?? []);
  if (fromList.length > 0) return fromList;
  return uniqueIds([input.locationId]);
}

export function primaryLocationId(locationIds: string[]): string | null {
  return locationIds[0] ?? null;
}

export function locationNamesLabel(locations: AssignedLocation[], empty = "Bez lokacije"): string {
  if (locations.length === 0) return empty;
  return locations.map((location) => location.name).join(", ");
}

/**
 * Prisma filter: employee is assigned to any of the given locations.
 * Uses MembershipLocation when rows exist, otherwise the primary locationId.
 */
export function membershipLocationWhere(locationIds: string[]) {
  const ids = uniqueIds(locationIds);
  if (ids.length === 0) return { id: "___none___" };
  return {
    OR: [
      { locations: { some: { locationId: { in: ids } } } },
      { AND: [{ locations: { none: {} } }, { locationId: { in: ids } }] },
    ],
  };
}

export function membershipAtLocationWhere(locationId: string) {
  return membershipLocationWhere([locationId]);
}

export function actorMembershipScope(actor: { managesAllLocations: boolean; locationIds: string[] }) {
  if (actor.managesAllLocations) return {};
  return membershipLocationWhere(actor.locationIds);
}

export function mergeScopedLocationIds(
  requested: string[],
  existing: string[],
  actor: { managesAllLocations: boolean; locationIds: string[] },
): string[] {
  if (actor.managesAllLocations) return uniqueIds(requested);
  const allowed = new Set(actor.locationIds);
  const keptOutsideScope = existing.filter((id) => !allowed.has(id));
  const nextInScope = requested.filter((id) => allowed.has(id));
  return uniqueIds([...nextInScope, ...keptOutsideScope]);
}
