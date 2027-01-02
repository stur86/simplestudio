# Desktop release plan and checklist

Proposed milestones are `0.6.0-beta.1` for testing and `0.6.0` for general download.
Keep the current release available until the desktop packages pass the checks below.
The website keeps its browser library, and the standalone HTTP server remains a separate build.

A checked item records work completed on the experiment branch. Run the platform
checklist again against the exact archives proposed for release.

## 1. Protect the open document

- [x] Start blank and use JSON files. Keep theme preferences separate from the song.
- [x] Show the current filename or title with an asterisk after a change. Undoing back to the saved state clears it.
- [x] Ask Save, Discard or Cancel on a normal window close, New, Open and Load example song.
- [x] Commit the active field before checking for changes, including a title on a song without tracks.
- [x] Wait for the write to succeed. Stay open if the picker is cancelled, the write fails, or another edit arrives.
- [x] Exercise native window close, Cancel and Discard on Linux x64 and Windows x64.
- [ ] Verify macOS close and application quit separately, including Cmd+W and Cmd+Q.
- [ ] Verify the first Save, Save As, overwrite confirmation, permission errors and recovery from a failed save in each native package.
- [ ] Check reload shortcuts and navigation so they cannot bypass the prompt. Document the limits of protection during forced termination.

**Exit test** — Edit the title without pressing Enter, close the window and cancel.
Check the edit survived. Close again, choose Save, then cancel the picker. Close again,
save to a new path, relaunch and reopen that file. Compare the title, instruments,
sections and notes. Repeat with a previously saved song, then try Discard and
verify that the original file is unchanged.

## 2. Keep agent access optional

- [x] Start the desktop MCP endpoint disabled on each launch. Reject MCP calls and new agent WebSocket connections while disabled.
- [x] Put Run server and Stop server in AI → Connect an agent. Show the active URL and setup commands when running.
- [x] Test a rejected request, a successful `get_song` and another rejection after stopping.
- [ ] Verify stopping access during a long export and reconnecting from a real agent.
- [x] Handle a busy port 3000 without blocking startup. Try another loopback port and display the actual address.
- [x] Launch two independent Linux desktop windows and verify that closing one leaves the other available.
- [ ] Make startup errors visible without a terminal.

The local HTTP listener still serves the studio and native file dialogs when MCP
is off. The switch controls agent access for this session. The standalone browser
server retains its existing agent behaviour.

## 3. Verify audio and files on each platform

Test the extracted archive on a clean machine without Bun or a development checkout.
Record the OS, CPU, webview version and result in the release issue.

| Package | Launch offline | Native file and exit tests | Live sound and recording | WAV and JSON round trip |
| --- | --- | --- | --- | --- |
| Windows x64 | Pending | Pending | Pending | Pending |
| macOS Apple Silicon | Pending | Pending | Pending | Pending |
| macOS Intel | Pending | Pending | Pending | Pending |
| Linux x64 | Pending | Pending | Pending | Pending |
| Linux ARM64 | Pending | Pending | Pending | Pending |

- [ ] Play the example and a dense song for at least ten minutes. Test note previews, pause, restart, loop, backgrounding and changing output devices.
- [ ] Test microphone permission granted and denied, recording, playback and audio import.
- [ ] Export a WAV and a two-file loop, listen to both and check cancellation. Test spaces and non-ASCII filenames.
- [ ] Open a JSON song downloaded from the previous version. Check malformed input leaves the open song unchanged.
- [ ] Test native Linux separately from WSLg. Document the Windows build as the WSL workaround until the WSLg dropout is resolved.

## 4. Package and test a beta

- [ ] Update `scripts/build-downloads.ts` to build the desktop entry point and preserve all five existing archive names.
- [ ] Package a Windows executable with icon and no extra console, macOS app bundles with microphone usage text, and executable Linux packages with WebKitGTK 6 and Zenity instructions.
- [ ] Decide signing and notarisation for the beta and final builds. Document any unsigned packages.
- [ ] Update CI to launch each packaged app, verify a rendered studio, check that MCP starts disabled and exercise a clean shutdown. A successful HTTP fetch alone misses webview failures.
- [ ] Require results for both Mac packages before announcing support. Provide a virtual display and native dependencies to Linux runners.
- [ ] Run type checking, all tests, sound checks and the website build. Check that the desktop UI bundle contains no browser storage.
- [ ] Make the beta a GitHub prerelease. The existing tag workflow publishes a regular release and deploys the website, so change it before pushing a beta tag.

## 5. Publish the stable release

- [ ] Complete the platform matrix, resolve data-loss or playback regressions and retest the affected archives.
- [ ] Update the homepage, README, migration instructions and version together. Explain file-only saving, system requirements and optional agent access.
- [ ] Verify the tag matches the version, publish the tested archives and check all download links from a fresh browser.
- [ ] Keep the previous release available for rollback. If a blocker appears, restore its download links and identify affected versions in the release notes.

## Follow-up polish

- [ ] Remember window size and position, with a fallback for disconnected displays.
- [ ] Add Save As shortcuts, recent files, an About dialog and opening a file from the command line.
- [ ] Evaluate drag and drop and file associations while retaining compatibility with existing JSON songs.
