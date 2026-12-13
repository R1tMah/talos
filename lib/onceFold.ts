/**
 * How the TALOS page lays out its occasional cards. The owner has enough tabs that they fold
 * under "Once in a while"; everyone else has few, so the fold would only hide them and they sit
 * in the main grid. Until ownership is known, neither: showing the fold and then moving the cards
 * out of it would make them jump.
 */
export function onceFold(isOwner: boolean | null): "fold" | "grid" | null {
  if (isOwner === null) return null;
  return isOwner ? "fold" : "grid";
}
