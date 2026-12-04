// Hand a file to the browser to save. On iPhone Safari this opens the download / share prompt
// ("Save to Files", open in Excel); on a computer it goes to the Downloads folder.
export function saveBlob(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000); // Safari needs the URL alive for a moment
}
