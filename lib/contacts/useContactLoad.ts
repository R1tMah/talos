"use client";

import { useDocumentLoad } from "../documents/useDocumentLoad";
import type { ContactLoad } from "./ContactLoad";

/**
 * A contacts read, made on mount and again after any write or Undo anywhere; a failed reload
 * keeps what was shown (`stale`). ContactLoad has DocumentLoad's shape, so the library's hook
 * serves as it is.
 */
export const useContactLoad: <T>(load: () => Promise<ContactLoad<T>>) => { result: ContactLoad<T> | null; stale: boolean; reload: () => Promise<void> } = useDocumentLoad;
