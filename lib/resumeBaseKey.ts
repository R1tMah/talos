/**
 * A base's key: the tag bank items carry to say they're meant for it. Its tag_key; else, for a
 * template from before tag_key (20261224130000_resume_bases), the name's letters, lowercased
 * (swe → swe; aiml, ai or ml → aiml, the rule the builder always used); else its id. The same
 * rule as the database's resume_template_key().
 */
export function baseKey(t: { id: string; name: string; tagKey: string | null }): string {
  if (t.tagKey) return t.tagKey;
  const n = t.name.toLowerCase().replace(/[^a-z]/g, "");
  if (n === "swe") return "swe";
  if (n === "aiml" || n === "ai" || n === "ml") return "aiml";
  return t.id;
}
