// Files for the user.

/** Let the browser save a file. Text becomes a JSON file. */
export function downloadFile(fileName: string, content: string | Blob): void {
  const file = content instanceof Blob ? content : new Blob([content], { type: "application/json" });
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}
