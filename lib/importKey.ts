/** What makes two applications the same job for an import: company and position, any case. */
export const importKey = (company: string, position: string) => `${company.trim().toLowerCase()}\u001f${position.trim().toLowerCase()}`;
