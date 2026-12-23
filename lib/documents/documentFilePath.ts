/**
 * Where a library file goes in the 'documents' bucket: the user's folder (the only one Storage
 * lets them write), the document's id, then a fresh uuid. No name the user chose appears in it.
 */
export const documentFilePath = (userId: string, documentId: string, fileId: string) => `${userId}/${documentId}/${fileId}`;
