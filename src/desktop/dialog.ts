import { extname, isAbsolute } from "node:path";

/** No user text is interpolated into a script. The suggested name is a basename. */
export async function chooseFile(suggestion?: string): Promise<string | null> {
  const save = suggestion !== undefined;
  const extension = suggestion?.endsWith(".wav") ? "wav" : "json";
  const title = save ? (extension === "wav" ? "Export audio" : "Save song") : "Open song";
  let command: string[];
  if (process.platform === "win32") {
    const script = `
      $ErrorActionPreference = "Stop"
      [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
      Add-Type -AssemblyName System.Windows.Forms
      $d = New-Object System.Windows.Forms.${save ? "Save" : "Open"}FileDialog
      $d.Title = "${title}"
      $d.Filter = "${extension.toUpperCase()} files|*.${extension}"
      $d.DefaultExt = "${extension}"
      $d.FileName = $env:STUDIO_FILENAME
      if ($d.ShowDialog() -eq "OK") { [Console]::Write($d.FileName) }
    `;
    command = ["powershell.exe", "-NoProfile", "-NonInteractive", "-STA", "-Command", script];
  } else if (process.platform === "darwin") {
    const chooser = save
      ? 'choose file name with prompt "' + title + '" default name (system attribute "STUDIO_FILENAME")'
      : 'choose file with prompt "Open song" of type {"json"}';
    command = ["osascript", "-e", `try
      return POSIX path of (${chooser})
    on error number -128
      return ""
    end try`];
  } else {
    if (!Bun.which("zenity")) throw new Error("Install Zenity to use the file dialogs.");
    command = ["zenity", "--file-selection", "--title=" + title, "--file-filter=*." + extension];
    if (save) command.push("--save", "--confirm-overwrite", "--filename=" + suggestion);
  }
  const child = Bun.spawn(command, {
    env: { ...process.env, STUDIO_FILENAME: suggestion ?? "" },
    stdout: "pipe", stderr: "pipe",
  });
  const [code, output, error] = await Promise.all([
    child.exited, new Response(child.stdout).text(), new Response(child.stderr).text(),
  ]);
  if (code === 1 && command[0] === "zenity") return null;
  if (code !== 0) throw new Error(error.trim() || "The file dialog could not open.");
  const path = output.replace(/\r?\n$/, "");
  if (!path) return null;
  if (!isAbsolute(path) || extname(path).toLowerCase() !== "." + extension) {
    throw new Error("Choose a file ending in ." + extension);
  }
  return path;
}
