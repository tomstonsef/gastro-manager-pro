const CROATIAN: Record<string, string> = {
  đ: "d",
  č: "c",
  ć: "c",
  š: "s",
  ž: "z",
};

export function slugify(value: string): string {
  const lowered = value
    .trim()
    .toLowerCase()
    .replace(/[đčćšž]/g, (character) => CROATIAN[character] ?? character);
  const slug = lowered
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);
  return slug || "tvrtka";
}
