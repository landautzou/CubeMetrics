# Spec: solve storage and saved-solve video

Status: built on branch `video-capture` (2026-12-17). Built with the assumptions in Further Notes as written; they were not confirmed with the owner first. See "As built" at the end. Builds on [video-capture.md](video-capture.md) (phase 1) and [../research/video-storage.md](../research/video-storage.md).

## Problem Statement

Solve times live in browser local storage, which is capped at 5 MiB. The app already holds about 5,000 to 10,000 solves before that cap is reached. The next feature, camera footage of solves, would add video far larger than the times: roughly 2 to 5 GB per hour at webcam quality. Keeping all of it would fill the browser's storage for this site and risk the browser evicting solve times with the footage.

The user wants two things. Times should be stored safely with room to grow. Video should be kept only when the user chooses, and the analysis of every solve should always be kept.

## Solution

Solve times move to a larger browser store that handles many solves. Each solve also keeps a small analysis record, which will hold per-phase timings and move data once cube tracking exists. Video is handled by choice:

- **Save live**: while recording a solve, the user can save its footage.
- **Upload and save**: the user can attach a video file to a solve and keep it.
- **Otherwise**: the video is used for analysis and then discarded. Only the analysis record stays.

Saved video is capped by a storage limit the user sets. When the cap or the browser's quota is reached, the app refuses the new save with a clear message. It never drops the solve time to make room.

The app asks the browser to keep the storage persistent, and it tells the user if the browser has not granted that.

## User Stories

1. As a solver, I want my solve times to keep working after I have thousands of them, so that my history is never cut off.
2. As a solver, I want my existing times moved over automatically the first time I open the new version, so that I lose nothing.
3. As a solver, I want the move to be safe, so that a failed migration leaves my old times intact.
4. As a solver, I want the app to ask the browser to keep my data, so that my times are not removed under storage pressure.
5. As a solver, I want to be told when the browser has not granted persistent storage, so that I know my data could be cleared.
6. As a solver, I want every solve to keep its analysis record, so that per-solve breakdowns are always available.
7. As a solver, I want unsaved solves to discard their video after analysis, so that footage I did not choose to keep does not take space.
8. As a solver, I want to save the footage of a solve while it is recorded, so that I can keep a run I am proud of.
9. As a solver, I want to upload a video file to an existing solve and keep it, so that I can add footage I recorded elsewhere.
10. As a solver, I want a clear choice about which footage to keep, so that I am never surprised by what was stored.
11. As a solver, I want to see how much storage my saved videos use, so that I can judge what to delete.
12. As a solver, I want to set a cap on saved-video storage, so that the app cannot grow without limit.
13. As a solver, I want the app to refuse a save that would exceed the cap, with a message that says why, so that I know what to do.
14. As a solver, I want a save that fails for lack of space to leave my solve time intact, so that the time is not lost.
15. As a solver, I want to delete a saved video without deleting the solve time or its analysis, so that I can free space and keep the record.
16. As a solver, I want to delete a solve and everything attached to it in one action, so that nothing is left behind.
17. As a solver, I want to change my mind later and save a video that I discarded, so that I am not locked into the first choice.
18. As a solver, I want to know that a discarded video cannot be recovered, so that I decide with the facts.
19. As a solver, I want to export my saved videos as files, so that I can keep copies outside the browser.
20. As a solver, I want the app to work offline, so that practice sessions do not depend on a connection.
21. As a solver, I want the app to keep using the existing settings, scramble and statistics behaviour, so that the change does not affect how I use it.
22. As a solver, I want the app to remain usable when IndexedDB or OPFS is unavailable, so that I can still time solves, with video unavailable and a clear message.
23. As a developer, I want the solve store to sit behind one interface, so that tests can use an in-memory version.

## Implementation Decisions

- **Solve store.** One persistence module holds solve records and their analysis records. It replaces direct localStorage use for solves. Settings keep their existing storage for now; moving them is out of scope.
- **Analysis record.** Per solve, it holds the solve start, inspection start, total time, penalty, and the list of phase boundaries and move events. Phase boundaries and move events are empty until cube tracking exists. The record must stay small (a few kilobytes per solve). Video is never stored in this record.
- **Video store.** Saved video is stored in a file-like store (OPFS) written from a worker. Video is referenced from the solve record by an id and a size.
- **Saved-video cap.** A user-set cap in bytes. Default 10 GB. The app reads current use and refuses a save that would exceed the cap, or that the browser's quota would reject.
- **Persistence request.** On first use, the app requests persistent storage. The grant result is stored and shown in settings. The app reads it on each start and warns if it is not granted.
- **Migration.** On first start after the update, the app reads the old local-storage solve data, writes every solve to the new store, checks the count and total, and only then removes the old data. If any step fails, the old data is kept and the user sees a message. Migration runs once, and a flag records completion.
- **Recording choice.** Recording goes on for half a second after the timer stops, so the video shows how the solve ended. Starting the next solve within that time discards it, as it does any unsaved video. While a solve is recorded, the footage is kept in memory or a temporary file and analysed as it arrives. When the solve ends, the user chooses Save or Discard. Discard deletes the video. Save writes it to the video store under the cap.
- **Analysis-only path.** Phase 2 analysis runs on each frame and writes to the analysis record. The video is released when analysis of the solve ends.
- **Upload.** An uploaded file is accepted only if its frame rate passes the phase 1 check. It is then saved under the same cap rule.
- **Deletion.** Deleting a saved video removes the file and clears the reference on the solve. Deleting a solve removes its analysis record and video, in one action with a confirmation step.
- **Export.** A saved video can be downloaded as a file. Export does not remove the saved copy.
- **Failure behaviour.** A quota error on save is shown to the user. The solve time and analysis record are written first, so a failed video save never loses the solve. If the video store is unavailable, recording is disabled with a message and timing still works.

Prototype note: none yet.

## Testing Decisions

- **What makes a good test.** Tests check what the user sees and what is stored: solves after a restart, migrated counts, the cap refusing a save, and a deleted solve leaving nothing behind. They do not check internal calls.
- **Seam.** One seam: the solve-store interface (save and load solve and analysis records, save/load/delete video, report usage, request persistence). Tests replace it with an in-memory version. This is the single new seam.
- **Modules tested.**
  - Solve store: round trip, deletion removing video, quota errors leaving the solve in place.
  - Migration: success path, a failure partway through leaving the old data intact, and running only once.
  - Cap logic: refusal at the limit, and exact-limit behaviour.
  - App behaviour: Save and Discard choices, upload gating by frame rate, and the persistence warning.
- **Prior art.** App tests set up their state with a storage Map and fake clock. Use the test globals, and do not import from the test framework, as the repo already requires. The solve-store fake follows the same pattern as the existing storage Map.
- **Not tested here.** Real browser quota numbers and eviction. These need a manual check on each target browser.

## Out of Scope

- Cube tracking, phase detection and move inference (phases 2 and 3 of the video-capture spec).
- Cloud storage, sync and sharing. The research compared R2, B2 and Drive; none is chosen here.
- Moving settings out of local storage.
- Automatic choice of which solves count as PBs. The first version asks the user; automatic PB selection is a later change.
- Video re-encoding (cropping, downscaling, codec choice). Saved video is stored as recorded in this spec.

## Further Notes

- Assumptions made without asking (confirm before building): the default cap of 10 GB; discard-by-default for non-saved solves; the Save/Discard choice shown at the end of each solve; export offered in the first version.
- Figures behind the cap and the per-solve sizes come from the research note, and several are marked there as unverified (webcam bitrate, average footage per solve).
- The to-spec process asks for a check on seams with the user. The one new seam (the solve-store interface) still needs that confirmation.

## As built

- The seam is `SolveStore` in `src/storage/solveStore.ts`. The browser version (`src/platform/browserSolveStore.ts`) keeps solves and timing records in IndexedDB and video in OPFS, written by `src/platform/videoWorker.ts`. Tests use `memorySolveStore()`.
- The video reference on a solve also carries the video's MIME type, because OPFS files lose it and export needs it for the file extension.
- Webcam footage is recorded with `MediaRecorder` from the moment the timer leaves idle, and only once the webcam has passed the frame-rate check. A Save bar appears over the camera feed after the solve. Not pressing Save discards the video when the next solve starts.
- "Change my mind later" (story 17) is served by attaching a file to the solve from its popup; recorded footage that was discarded is gone, as story 18 requires.
- If IndexedDB can't be opened, or the move from local storage fails, the app keeps timing with the old local-storage key and saves no video, and says so.
- Persistent storage is requested once (the answer is kept under `cubemetrics.persistence`); later starts read `persisted()` without warning. Settings → video shows it, with an "Ask again" button.
- Checked in headless Edge against the production build: migration of three old solves, a recorded solve saved to OPFS and deleted again, the Settings rows, and a reload.
- Owner decisions after the build (2026-12-17): the default limit is 5 GB (raise it in Settings → video). Video is never saved without pressing Save, and that includes a file attached to a solve, which now gets the same Save bar once it passes the frame-rate check. The bar shows only "Keep … (size)? Save": there is no Discard button, because an unsaved video is dropped when the next solve starts. The persistent-storage warning shows only on the first start that is refused. Recording still waits for the webcam to pass the frame-rate check, and the `SolveStore` seam stands as built.
