/** MaxOff's own link to a Drive item (an Admin's "Open in Drive", the pasted link shown again). */
export function driveItemUrl(item: {
  id: string;
  /** Null: not known yet, so Google is left to say what it is. */
  folder: boolean | null;
  resourceKey?: string | null;
}): string {
  const id = encodeURIComponent(item.id);
  if (item.folder === null) {
    const key = item.resourceKey ? `&resourcekey=${encodeURIComponent(item.resourceKey)}` : "";
    return `https://drive.google.com/open?id=${id}${key}`;
  }
  const path = item.folder ? `drive/folders/${id}` : `file/d/${id}/view`;
  const query = item.resourceKey ? `?resourcekey=${encodeURIComponent(item.resourceKey)}` : "";
  return `https://drive.google.com/${path}${query}`;
}
