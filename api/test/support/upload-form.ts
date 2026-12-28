/** A multipart body holding `file` and the other fields. */
export function uploadForm(file: Blob, fields: Record<string, string> = {}): FormData {
  const form = new FormData();
  form.set('file', file);
  for (const [name, value] of Object.entries(fields)) form.set(name, value);
  return form;
}
