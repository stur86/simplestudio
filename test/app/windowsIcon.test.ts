// Tests that the Windows program gets the icon of Simple Studio.
import { expect, test } from "bun:test";
import { withIcon } from "../../scripts/windows-icon.ts";

const SECTION = 0x200;
const ADDRESS = 0x1000;
const GROUP_DATA = 0x100;
const ICON_DATA = 0x120;

/** Make the parts of a Windows program that matter here: one section with an icon and its group. */
function makeProgram(iconSize: number): Buffer {
  const file = Buffer.alloc(SECTION + 0x400, 0xee);
  file.writeUInt32LE(0x40, 60);
  file.writeUInt16LE(1, 0x46);
  file.writeUInt16LE(0, 0x54);
  file.write(".rsrc\0\0\0", 0x58, "latin1");
  file.writeUInt32LE(ADDRESS, 0x58 + 12);
  file.writeUInt32LE(SECTION, 0x58 + 20);

  /** Write a folder with entries: the number of each one and its target. */
  const folder = (at: number, entries: [number, number][]) => {
    file.writeUInt32LE(entries.length << 16, SECTION + at + 12);
    entries.flat().forEach((value, index) => file.writeUInt32LE(value, SECTION + at + 16 + index * 4));
  };
  const isFolder = 0x80000000;
  folder(0, [[3, isFolder + 0x30], [14, isFolder + 0x50]]);
  folder(0x30, [[1, 0x80]]);
  folder(0x50, [[1, 0x90]]);
  file.writeUInt32LE(ADDRESS + ICON_DATA, SECTION + 0x80);
  file.writeUInt32LE(iconSize, SECTION + 0x84);
  file.writeUInt32LE(ADDRESS + GROUP_DATA, SECTION + 0x90);
  file.writeUInt32LE(20, SECTION + 0x94);
  file.writeUInt16LE(1, SECTION + GROUP_DATA + 4);
  return file;
}

test("the new icon takes the place of the old one, with its own size", () => {
  const png = Buffer.from("a small picture");
  const program = makeProgram(40);
  const changed = withIcon(program, png);
  const at = SECTION + ICON_DATA;
  expect(changed.length).toBe(program.length);
  expect(changed.subarray(at, at + png.length).equals(png)).toBe(true);
  expect(changed.readUInt32LE(SECTION + 0x84)).toBe(png.length);
  expect(changed.readUInt32LE(SECTION + GROUP_DATA + 14)).toBe(png.length);
  expect(changed.subarray(at + 40).equals(program.subarray(at + 40))).toBe(true);
});

test("an icon that is too large is refused, so that it cannot damage the program", () => {
  expect(() => withIcon(makeProgram(10), Buffer.alloc(11))).toThrow("larger");
});
