# Research: storage for solve data and saved solve video

Status: research notes, not a decision. Read dates: 2026-12-17. Figures marked **UNVERIFIED** could not be confirmed on a primary page. Prices and browser quotas change; re-check before acting.

## Question

Solve times are stored locally today. Optional video of solves (webcam or uploaded file) would be analysed in real time for phase timings (inspection, cross, F2L, OLL, PLL), TPS and move rotations. Video is large. Can storage be kept small, and where should saved video live?

## Proposed model (from the owner)

- Every solve is analysed. The analysis output is always kept.
- The user chooses to save a solve's video (for example, PB single, mo3 or ao5). Saved solves keep their video.
- Unsaved solves keep no video. The video is used for analysis and discarded.

## Findings

### 1. Derived data is tiny; video is not

Source: analysis agent, reading the repo (`src/stats/stats.ts`, `src/timer/timer.ts`, `src/app/useTimer.ts`). Repo claims were not re-checked by the lead.

- The solve record stores ms, penalty, scramble, date and comment. Inspection start and phase boundaries are not stored.
- Derived data per solve (sticker-state keyframes, a move-change event log, phase boundaries, inspection ms, TPS): roughly **1 to 3 KB** with JSON overhead.
  - One 3x3 state is 54 stickers x 6 colours, about 21 bytes raw at 3 bits per sticker. Full per-frame states at 60 fps for a 60 s solve would be about 76 KB, so only change events and keyframes should be kept.
  - Move count per solve (assumed 50 to 80) is **UNVERIFIED**.
- Video at 720p30 is about 2.25 GB per hour at 5 Mbps (see table below). Derived data is about four orders of magnitude smaller.

The timer gives total time and inspection penalty. Phase boundaries (F2L, OLL, PLL) need either the video or move events. Inspection duration needs one new field: the inspection start, saved alongside the solve start.

### 2. Browser storage limits

Sources: WHATWG Storage Standard (https://storage.spec.whatwg.org/), IndexedDB (https://www.w3.org/TR/IndexedDB/), File System Standard (https://fs.spec.whatwg.org/), MDN quota and eviction page (https://developer.mozilla.org/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria), WebKit storage policy post (https://webkit.org/blog/14403/updates-to-storage-policy/), Chromium IndexedDB and blob READMEs (https://chromium.googlesource.com/chromium/src/+/HEAD/content/browser/indexed_db/docs/README.md, https://chromium.googlesource.com/chromium/src/+/HEAD/storage/browser/blob/README.md).

- **localStorage is capped at 5 MiB per origin** (Storage Standard §4.1). The current single-key solve store breaks after roughly 5,000 to 10,000 solves, depending on record size. Moving solves to IndexedDB is needed regardless of video.
- **Disk quota is not the binding limit on desktop.** Chromium gives an origin up to 60% of disk. Firefox best-effort is the smaller of 10% of disk or 10 GiB, shared per site group. Safari gives browser apps about 60% per origin.
- **Eviction is per origin, least-recently-used, and deletes the whole origin** for non-persistent storage. Solves and videos share one origin pool, so pressure can remove solve times with the videos. Mitigate with `navigator.storage.persist()`. Chromium and Safari decide from heuristics; Firefox prompts. Safari also evicts script-created data after 7 days without interaction (not for installed web apps).
- **Quota is shared and not app-enforceable.** The app must read `navigator.storage.estimate()` for its own cap and handle `QuotaExceededError` on every write. estimate() is a rough, implementation-defined figure.
- **Blobs**: IndexedDB stores File and Blob by structured clone. Chromium keeps blobs outside LevelDB so large values work. Disk quota for blobs is UNVERIFIED relative to origin quota.
- **OPFS** supports sync access handles in workers for append-style writes. `createWritable()` copies the whole existing file on each reopen, so appends should use a sync handle.
- **MediaRecorder with `timeslice`** emits chunks, so recording can stream to storage rather than buffer the whole video (MDN MediaRecorder page).

Not verified: Firefox IndexedDB blob file location and size threshold.

### 3. Off-device offload

Source: provider pricing and docs, read 2026-12-17. Prices are list rates, UNVERIFIED where noted.

| Provider                      | Storage per GB-month                                                                  | Egress                                   | Free tier                               | Notes                                                                            |
| ----------------------------- | ------------------------------------------------------------------------------------- | ---------------------------------------- | --------------------------------------- | -------------------------------------------------------------------------------- |
| Cloudflare R2 Standard        | $0.0185 (rising to $0.015 on 2027-01-01 for new accounts; source states the schedule) | Free                                     | 10 GB-month                             | Class A $4.50/M, Class B $0.36/M. IA $0.01 with 30-day minimum and retrieval fee |
| Backblaze B2                  | ~$0.00695 ("from $6.95/TB/mo")                                                        | Free to 3x average stored, then $0.01/GB | 10 GB                                   | No minimum duration or object size on the page                                   |
| AWS S3 Standard               | UNVERIFIED ~$0.023 (page not fully extracted)                                         | UNVERIFIED ~$0.09/GB after first 100 GB  | 100 GB egress free                      | Standard-IA has 30-day minimum and 128 KB minimum object                         |
| Google Cloud Storage Standard | ~$0.020/GiB (Iowa), $0.026 (US multi-region)                                          | $0.12/GiB (0 to 10 TiB)                  | 5 GB-month                              | Nearline/Coldline/Archive have minimum durations                                 |
| Supabase Pro                  | $0.0213/GB over 100 GB                                                                | $0.09/GB over 250 GB uncached            | 1 GB; **50 MB max upload on free plan** | Base plan fee UNVERIFIED (recalled $25/month)                                    |
| Google One (personal)         | n/a                                                                                   | n/a                                      | 15 GB shared                            | Basic 100 GB $1.99/mo                                                            |
| Dropbox Plus (personal)       | n/a                                                                                   | n/a                                      | 2 GB                                    | 2 TB at $9.99/mo                                                                 |

**Browser upload.** Presigned PUT works for R2 and S3 with a CORS rule (R2: `AllowedMethods: ["PUT"]`, `AllowedHeaders: ["Content-Type"]`). Backblaze B2 has no presigned URLs: a server calls `b2_get_upload_url`, then the browser uploads with the CORS rule allowing `X-Bz-File-Name` and `X-Bz-Content-Sha1`. GCS CORS applies to the XML API only. Google Drive can be uploaded from the browser via OAuth with the `drive.file` scope, which is non-sensitive.

**Backend.** R2, S3, GCS and B2 need a small signing function so keys never reach the browser. Supabase needs a service key server-side. Drive and Dropbox can use browser OAuth with PKCE, with a backend only for long-lived refresh tokens (UNVERIFIED for Dropbox).

**Terms.** Providers bar illegal and infringing content; none found restricts personal video. Privacy: identifiable footage of people is personal data under GDPR-style laws (general understanding, UNVERIFIED legal point). Owner-only storage is low risk; a shared app would need a privacy notice, retention policy and deletion path.

**Worked cost** (50 MB per saved video; realistic read pattern is about 0.2 GB egress per month):

| Provider                      | 10 GB          | 100 GB | 1 TB   |
| ----------------------------- | -------------- | ------ | ------ |
| R2 Standard                   | $0 (free tier) | $1.67  | $18.32 |
| B2                            | $0             | $0.63  | $6.88  |
| S3 Standard (UNVERIFIED rate) | $0.23          | $2.30  | $23.00 |
| GCS Standard                  | $0.10          | $1.90  | $19.90 |
| Google One                    | $0             | $1.99  | $9.99  |
| Dropbox Plus                  | $9.99          | $9.99  | $9.99  |

Under a heavy read pattern (every saved video read weekly, egress about 4.3 x stored), S3 and GCS egress would reach about $30 to $40 per month at 100 GB and several hundred dollars at 1 TB. R2 stays free on egress. B2 would be about $20 at 1 TB.

### 4. Shrinking the kept video

Sources: YouTube upload bitrate guidance (https://support.google.com/youtube/answer/1722171?hl=en), WebCodecs (https://www.w3.org/TR/webcodecs/), requestVideoFrameCallback (https://wicg.github.io/video-rvfc/), MDN VideoDecoder and VideoEncoder, MediaRecorder (https://w3c.github.io/mediacapture-record/), caniuse WebCodecs (https://caniuse.com/webcodecs).

| Stream                     | Bitrate  | GB per hour | GB per 1,000 solves at 20 s |
| -------------------------- | -------- | ----------- | --------------------------- |
| 720p30                     | 5 Mbps   | 2.25        | 12.5                        |
| 720p60                     | 7.5 Mbps | 3.4         | 18.8                        |
| 1080p30                    | 8 Mbps   | 3.6         | 20.0                        |
| 1080p60                    | 12 Mbps  | 5.4         | 30.0                        |
| 720p30 at 2 Mbps (assumed) | 2 Mbps   | 0.9         | 5.0                         |

Caveats: YouTube figures are upload recommendations, not webcam capture rates. Real webcam bitrate and the 20 s average per solve are **UNVERIFIED** assumptions.

Options for a smaller kept copy:

- Crop to the cube region and downscale (480x480 at 30 fps, about 1 Mbps, about 0.45 GB/h, UNVERIFIED estimate). This is the largest single saving.
- Lower frame rate (15 fps) reduces size further but may not allow fine sticker reading.
- AV1 is usually 30 to 50% smaller than H.264 at equal quality (UNVERIFIED).
- Encoding: WebCodecs `VideoEncoder` in a worker (check `isConfigSupported()` first), with `MediaRecorder` as fallback.

**Analysis path.** Use `requestVideoFrameCallback` for webcam or playing video. Use WebCodecs `VideoDecoder` for every frame of a file, closing each `VideoFrame` promptly or decoding stalls. Run in a worker. WebCodecs is about 96% global support (Chrome 94, Firefox 130, Safari 16.4 partial). WebCodecs has no built-in MP4 demuxer (mp4box.js is a common choice, UNVERIFIED as the only option).

**Timing.** `performance.now()` is monotonic and coarsened to 100 µs when not cross-origin isolated, which is enough for solve timing. Audio timing (`AudioContext.currentTime`, 128-sample blocks) is not reliable for phase detection (UNVERIFIED).

**Risks.** rVFC may skip callbacks under load (detect via `presentedFrames` gaps). Low light can drop the camera frame rate, so the 30/60 fps check should run during the solve, not once. Unclosed VideoFrames stall the decoder.

## Options

1. **Device only, with a cap.** Solves in IndexedDB; saved video in OPFS, capped (for example 10 GB) with an export-to-file option. Cost $0; no backend. Limits: device-bound, eviction risk mitigated by `persist()`.
2. **Cloudflare R2 + signing Worker.** Zero egress; about $1.67 at 100 GB and $18 at 1 TB. Needs a backend, CORS and a retention cap.
3. **Backblaze B2 + signing function.** Cheapest at scale for storage; egress allowance of 3x stored, so heavy replay costs more.
4. **Google Drive (user's own).** Each user pays for their own storage; app uploads via OAuth with `drive.file`. Good if the app becomes shared.

## Recommended pipeline

1. Capture from one `<video>` element; analyse each frame in a worker and emit change events, phase boundaries and keyframes every 5 s (about 1 to 3 KB per solve), stored in IndexedDB for every solve.
2. Discard the video for unsaved solves once analysis ends.
3. For a saved solve, re-encode a cropped, downscaled copy (VP9 or AV1, 1 to 2 Mbps; about 0.5 to 1 GB per saved hour, UNVERIFIED) and store it in OPFS via a sync access handle, appending `MediaRecorder`/`VideoEncoder` chunks.
4. Call `navigator.storage.persist()`; enforce an app-set cap via `estimate()`; handle `QuotaExceededError` on every write.
5. If cloud is needed later, add a signed-upload path to R2 or B2. Not needed for a personal, single-device app.

## Unverified list

- Real webcam bitrate; 20 s average per solve; move count per solve.
- All GB-per-hour figures for cropped and AV1 options; AV1 saving percentage.
- S3 and Supabase base prices; S3 PUT rate.
- Dropbox API and upload details; Backblaze terms (page 404).
- Firefox IndexedDB blob storage details; Chromium blob disk quota vs origin quota.
- Phase-recognition accuracy from the cube-tracking pipeline (not researched).
