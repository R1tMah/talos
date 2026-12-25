/** A job a preparation entry can be for: its opportunity, and the record id the write functions take. */
export interface PrepJob {
  /** The opportunity's id (contract §4). */
  id: string;
  /** Its application's id once applied, else its to-apply row's: what log/update pass as p_record_id. */
  recordId: string;
  /** Every id an entry may have stored for it: the opportunity's, its application's, its to-apply row's. */
  ids: readonly string[];
  label: string;
  /** Its page (opportunityHref). */
  href: string;
}
