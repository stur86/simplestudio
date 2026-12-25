// Gives the Windows program its own icon. Bun can do this only when it runs on Windows, and the
// release is built on Linux. The program already has the icon of Bun, so ours takes its place.

/** The numbers of the types of resources in a Windows program. */
const ICON = 3;
const ICON_GROUP = 14;

/** A resource: where its data is in the file, and where the file keeps the size of the data. */
interface Resource {
  type: number;
  start: number;
  size: number;
  sizeAt: number;
}

/** Find all resources of a Windows program. */
function findResources(program: Buffer): Resource[] {
  const header = program.readUInt32LE(60);
  const sectionCount = program.readUInt16LE(header + 6);
  const firstSection = header + 24 + program.readUInt16LE(header + 20);
  const section = Array.from({ length: sectionCount }, (_, index) => firstSection + index * 40).find(
    (at) => program.toString("latin1", at, at + 8) === ".rsrc\0\0\0",
  );
  if (section === undefined) throw new Error("The Windows program has no resources.");
  const address = program.readUInt32LE(section + 12);
  const base = program.readUInt32LE(section + 20);

  /** Read a folder of the resource tree. The type is the number of the folder at the top. */
  const readFolder = (at: number, type?: number): Resource[] => {
    const count = program.readUInt16LE(at + 12) + program.readUInt16LE(at + 14);
    return Array.from({ length: count }, (_, index) => at + 16 + index * 8).flatMap((entry) => {
      const ownType = type ?? program.readUInt32LE(entry);
      const target = program.readUInt32LE(entry + 4);
      // The highest bit tells that the target is another folder.
      if (target >= 0x80000000) return readFolder(base + target - 0x80000000, ownType);
      const data = base + target;
      const start = program.readUInt32LE(data) - address + base;
      return { type: ownType, start, size: program.readUInt32LE(data + 4), sizeAt: data + 4 };
    });
  };
  return readFolder(base);
}

/**
 * Give a copy of a Windows program with another icon. It fails if the program does not have
 * exactly one icon image, because a later version of Bun can have more.
 *
 * @param png - A PNG image of 256 by 256 pixels. Windows makes the smaller sizes from it.
 */
export function withIcon(program: Uint8Array, png: Uint8Array): Buffer {
  const changed = Buffer.from(program);
  const resources = findResources(changed);
  const icons = resources.filter(({ type }) => type === ICON);
  const groups = resources.filter(({ type }) => type === ICON_GROUP);
  const [icon] = icons;
  const [group] = groups;
  if (!icon || !group || icons.length > 1 || groups.length > 1 || changed.readUInt16LE(group.start + 4) !== 1) {
    throw new Error("The Windows program does not have exactly one icon image.");
  }
  if (png.length > icon.size) throw new Error("The new icon is larger than the one in the program.");
  changed.fill(0, icon.start, icon.start + icon.size);
  changed.set(png, icon.start);
  changed.writeUInt32LE(png.length, icon.sizeAt);
  // The group tells the width and height, where 0 is 256, and the size of the data.
  changed.writeUInt16LE(0, group.start + 6);
  changed.writeUInt32LE(png.length, group.start + 14);
  return changed;
}
