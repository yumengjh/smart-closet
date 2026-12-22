type Piece = { id: string; role: string; displayUrl?: string | null }
/** 先看最占画面的：连衣裙、外套、上衣、下装，再是鞋包配件。 */
const ORDER = ['ONE_PIECE', 'OVERALL', 'OUTER', 'TOP', 'INNER', 'BOTTOM', 'SHOES', 'BAG', 'HAT', 'ACCESSORY']
const rank = (role: string) => { const at = ORDER.indexOf(role); return at < 0 ? ORDER.length : at }
/** 一套搭配拆成一格一件；放不下的收成最后一格上的“+N”。 */
export function outfitTiles<T extends Piece>(pieces: readonly T[], max = 4): { shown: T[]; more: number } {
  const seen = new Set<string>(), sorted = pieces.filter(p => p.displayUrl && !seen.has(p.id) && seen.add(p.id)).sort((a, b) => rank(a.role) - rank(b.role))
  return { shown: sorted.slice(0, max), more: Math.max(0, sorted.length - max) }
}
