/**
 * The four steps of deleting an account, in the order deleteAccount runs them. Each can run
 * again after a failure and finds less to do; each throws when it fails.
 */
export type DeleteAccountSteps = {
  /** Revokes Google and removes Plaid Items at their end, so access ends there too, not only here. */
  revokeGrants(userId: string): Promise<void>;
  /** Removes every file under the user's folder, in every bucket; returns how many. */
  removeFiles(userId: string): Promise<number>;
  /** Deletes every row of the user's, all or none (delete_account_rows); logs the counts. */
  deleteRows(userId: string, files: number): Promise<void>;
  /** Deletes the sign-in itself (Supabase Auth). */
  deleteAuthUser(userId: string): Promise<void>;
};
