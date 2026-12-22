/** Does the name of a game system of the diary (typed by the person) name the same game as a system of the catalog? Compared without case, accents and punctuation; one containing the other is enough ("Vaesen" and "Vaesen. Mityczne istoty"). */
export function sameSystem(diaryName: string, catalogNames: string[]): boolean {
  const norm = (x: string) =>
    x
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  const a = norm(diaryName);
  if (a.length < 3) return false;
  return catalogNames.some((n) => {
    const b = norm(n);
    return b.length >= 3 && (a === b || a.includes(b) || b.includes(a));
  });
}
