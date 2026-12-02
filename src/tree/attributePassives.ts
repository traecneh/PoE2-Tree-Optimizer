// The fourth component retains unassigned travel attributes without choosing a type.
export type AttributeAmounts = [number, number, number, number];
export type AttributeStat = { kind: "flat" | "increased" | "more"; amounts: AttributeAmounts };
export type AttributeTotals = { flat: AttributeAmounts; increased: AttributeAmounts; more: AttributeAmounts };

export function parseAttributeStat(raw: string): AttributeStat | undefined {
  const line = raw.trim().replace(/\s+/g, " ").toLowerCase();
  const flat = /^([+-]\d+(?:\.\d+)?) to (strength|dexterity|intelligence|any attribute|all attributes|(?:strength|dexterity|intelligence) and (?:strength|dexterity|intelligence))$/.exec(line);
  const percent = /^(\d+(?:\.\d+)?)% (increased|reduced|more|less) (attributes|strength|dexterity|intelligence|(?:strength|dexterity|intelligence) and (?:strength|dexterity|intelligence))$/.exec(line);
  if (!flat && !percent) return;
  const kind = flat ? "flat" : percent![2] === "more" || percent![2] === "less" ? "more" : "increased";
  const amount = flat ? Number(flat[1]) : Number(percent![1]) * (/^(reduced|less)$/.test(percent![2]) ? -1 : 1);
  if (!Number.isFinite(amount)) return;
  const target = flat ? flat[2] : percent![3];
  const amounts: AttributeAmounts = [0, 0, 0, 0];
  const targets = target === "all attributes" ? ["strength", "dexterity", "intelligence"]
    : target === "attributes" ? ["strength", "dexterity", "intelligence", "any attribute"] : target.split(" and ");
  for (const name of new Set(targets)) amounts[["strength", "dexterity", "intelligence", "any attribute"].indexOf(name)] = amount;
  return { kind, amounts };
}

export function emptyAttributeTotals(): AttributeTotals {
  return { flat: [0, 0, 0, 0], increased: [0, 0, 0, 0], more: [1, 1, 1, 1] };
}

export function addAttributeStat(totals: AttributeTotals, stat: AttributeStat): void {
  for (let i = 0; i < 4; i += 1) {
    if (stat.kind === "more") totals.more[i] *= Math.max(0, 1 + stat.amounts[i] / 100);
    else totals[stat.kind][i] += stat.amounts[i];
  }
}

export function modeledAttributeTotal(totals: AttributeTotals): number {
  // Continuous tree-only value, not a rounded character sheet or assumed gear.
  return totals.flat.reduce((sum, flat, i) => sum + flat
    * Math.max(0, 1 + totals.increased[i] / 100) * totals.more[i], 0);
}
