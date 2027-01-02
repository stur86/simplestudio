// Tests of the library of saved songs in the storage of the browser.
import { beforeEach, describe, expect, test } from "bun:test";
import { createBrowserLibrary } from "../../src/app/browserLibrary.ts";
import { createExampleSong } from "../../src/studio/exampleSong.ts";
import { createSong } from "../../src/song/commands.ts";
import { SongError } from "../../src/song/model.ts";

const KEY = "simplestudio.songs/";

beforeEach(() => localStorage.clear());

/** Make a library whose clock goes on by 1 for each save. */
function makeLibrary() {
  let time = 0;
  return createBrowserLibrary(localStorage, () => ++time);
}

describe("the library in the browser", () => {
  test("gives back a saved song, also to a new library", async () => {
    const song = createExampleSong();
    await makeLibrary().save("A / “b”", song);
    expect(await makeLibrary().load("A / “b”")).toEqual(song);
  });

  test("lists only its own songs, the newest first", async () => {
    const library = makeLibrary();
    localStorage.setItem("simplestudio.song", "{}");
    expect(await library.list()).toEqual([]);
    await library.save("One", createSong());
    await library.save("Two", createSong());
    await library.save("One", createSong({ title: "New" }));
    expect(await library.list()).toEqual([
      { name: "One", savedAt: 3 },
      { name: "Two", savedAt: 2 },
    ]);
    expect((await library.load("One")).title).toBe("New");
  });

  test("deletes one song", async () => {
    const library = makeLibrary();
    await library.save("One", createSong());
    await library.save("Two", createSong());
    await library.remove("One");
    expect((await library.list()).map(({ name }) => name)).toEqual(["Two"]);
    expect(library.load("One")).rejects.toThrow('There is no saved song "One".');
  });

  test("measures all that is in the storage, and each song", async () => {
    const library = makeLibrary();
    expect(await library.measure()).toEqual({ used: 0, limit: 5 * 1024 * 1024, songs: [] });
    localStorage.setItem("other", "12345");
    localStorage.setItem(`${KEY}Small`, "123");
    localStorage.setItem(`${KEY}Large`, "123456");
    const [small, large] = [KEY.length + 5 + 3, KEY.length + 5 + 6];
    expect(await library.measure()).toMatchObject({
      used: 10 + small + large,
      songs: [{ name: "Large", size: large }, { name: "Small", size: small }],
    });
  });

  test.each(["{ damaged", "null", "5", "{}", '{"savedAt":"x","song":{"version":3}}'])(
    "a damaged song %p is in the list, but does not open",
    async (text) => {
      const library = makeLibrary();
      await library.save("Good", createSong());
      localStorage.setItem(`${KEY}Bad`, text);
      expect(await library.list()).toEqual([
        { name: "Good", savedAt: 1 },
        { name: "Bad", savedAt: null },
      ]);
      expect(library.load("Bad")).rejects.toBeInstanceOf(SongError);
    },
  );

  test.each([
    ["QuotaExceededError", /no more space/],
    ["SecurityError", /did not permit/],
  ])("%s becomes an error that the user can read", async (name, message) => {
    const refuse = () => {
      throw new DOMException("No", name);
    };
    const library = createBrowserLibrary({ getItem: refuse, setItem: refuse, removeItem: refuse, key: refuse, length: 1 });
    for (const attempt of [library.save("One", createSong()), library.list(), library.load("One"), library.remove("One"), library.measure()]) {
      const error = await attempt.then(() => null, (reason: unknown) => reason);
      expect(error).toBeInstanceOf(SongError);
      expect((error as SongError).message).toMatch(message);
    }
  });
});
