# Research: using an iPhone as the camera on a Windows PC

Status: research notes, not a decision. Read dates: 2026-12-25 and 26. No iPhone was used, so nothing here was measured on a phone. Figures marked **UNVERIFIED** could not be confirmed on a primary page. App prices are US App Store prices and change.

"Inference" marks our own reasoning. Everything else comes from the linked source.

## Question

What are the realistic ways to use an iPhone as a live camera for a web app in Chrome, Edge or Brave on Windows? The app asks for 1280x720 at 60 fps and refuses anything under about 28.5 fps. It needs little blur, little compression and steady frames. A constant delay is fine.

## Short answer

- **There is a route today: a webcam app with a Windows program.** Camo is the best fit on paper. Its free version gives 720p with no watermark, over USB or Wi-Fi, and its pricing page lists all frame rates as free.
- **There is no built-in route.** Microsoft's connected camera lists Android only. Apple's Continuity Camera is for the Mac. A plain cable does not turn an iPhone into a webcam.
- **The QR code route (roadmap step 7) is possible.** Safari can send 720p60 or 1080p60 by WebRTC. But the maker of VDO.Ninja, which already does this, reports that viewers may get only 20 to 45 fps from a 60 fps capture. That can fall below the app's limit.
- **Recording on the phone and uploading the file avoids the live video link.** It works in the app now. It is the fallback, not a live camera.

**Recommendation:** tell iPhone and Windows users to use Camo over USB now. Test the QR route on a real iPhone before building it.

## Comparison

| Route                            | Cost                                             | Set-up                                 | Link                 | Best picture                              | Works in Chromium                         | Main catch                                                      |
| -------------------------------- | ------------------------------------------------ | -------------------------------------- | -------------------- | ----------------------------------------- | ----------------------------------------- | --------------------------------------------------------------- |
| Camo                             | Free at 720p; Pro for 1080p and up               | App, Windows program, Apple components | USB or Wi-Fi         | 720p free, 4K Pro; up to 120 fps listed   | Yes, maker names Chrome and Edge          | User must install a program; free 60 fps not tested             |
| DroidCam                         | Free at 640x480; Pro $4.99 or $12.99             | App, Windows program                   | USB or Wi-Fi         | 1080p, 60 fps setting                     | Yes, as a webcam                          | Free picture is too small                                       |
| iVCam                            | Trial, then 640x480; $7.99 a year to $24.99 once | App, Windows program                   | USB or Wi-Fi         | 4K, frame rate can be set                 | Yes, as a webcam                          | Watermark and ads until paid                                    |
| Iriun                            | Free; Pro $6.99                                  | App, Windows program                   | Wi-Fi                | Not found on a primary page               | Yes, as a webcam                          | Free limits not stated by the maker                             |
| OBS with an iPhone app           | Free with LensLink; others charge                | App, OBS, plugin, virtual camera       | USB or Wi-Fi         | 4K at 60 fps (LensLink)                   | Yes, through OBS Virtual Camera           | Most steps, and OBS must run                                    |
| NDI Camera                       | $19.99                                           | App, NDI Tools                         | Wi-Fi                | Not found on a primary page               | Yes, through NDI Webcam Input             | Paid, and Wi-Fi only                                            |
| Safari page to PC page (QR code) | Free to the user                                 | Scan a code                            | Wi-Fi                | 1080p60 reported, 20 to 45 fps may arrive | Yes, it is the app itself                 | Frame rate and sharpness not guaranteed; some networks block it |
| HDMI and a capture card          | Adapter, card and maybe an app                   | Hardware                               | Cable                | 1080p (Lightning), 4K60 (USB-C)           | Yes, if the card is a standard USB camera | Costs money; the phone app must hide its buttons                |
| Record, then move the file       | Free                                             | Settings once, then a copy each time   | USB, Wi-Fi or iCloud | 1080p60 and up                            | Yes, H.264 upload                         | Not live: no hands-free timer or live check                     |
| Microsoft Phone Link camera      | -                                                | -                                      | -                    | -                                         | -                                         | Android only                                                    |
| Continuity Camera                | -                                                | -                                      | -                    | -                                         | -                                         | Mac only                                                        |
| Plain cable, no app              | -                                                | -                                      | -                    | -                                         | -                                         | Not supported                                                   |

## 1. Browser to browser, paired by QR code

The iPhone opens a web page, the page opens the camera, and WebRTC sends the video to the PC page.

### Can Safari capture 60 fps?

- We found no frame rate cap in WebKit's capture code. It takes the sizes and frame rates that the iPhone's camera reports and picks one that supports the requested rate ([RealtimeVideoCaptureSource.cpp](https://github.com/WebKit/WebKit/blob/98a1ce90f932d1ce6b33da4ea03be6c98c04496c/Source/WebCore/platform/mediastream/RealtimeVideoCaptureSource.cpp)).
- VDO.Ninja's guide says iPhone 12 and newer give 1080p60 on the rear camera, on iOS above 16.0. iPhone 11 and older may give only 1080p30 or 720p60. It was last tested in May 2023 on an iPhone 12 Pro with iOS 16.2 ([VDO.Ninja guide](https://docs.vdo.ninja/guides/how-to-get-iphones-to-output-1080p-videos)).
- The same guide says the viewer may receive **20 to 45 fps**, and that capping at 30 fps can be steadier.
- WebKit sets the shortest and longest frame time to the same value on iOS ([AVVideoCaptureSource.mm](https://github.com/WebKit/WebKit/blob/98a1ce90f932d1ce6b33da4ea03be6c98c04496c/Source/WebCore/platform/mediastream/cocoa/AVVideoCaptureSource.mm)). Inference: 60 fps then limits each exposure to 1/60 s, which is less blur than 30 fps in dull light, but a darker or noisier picture.
- Safari gives a web page no control of exposure time or ISO. They are still marked as missing in [MediaStreamTrack.idl](https://github.com/WebKit/WebKit/blob/98a1ce90f932d1ce6b33da4ea03be6c98c04496c/Source/WebCore/Modules/mediastream/MediaStreamTrack.idl). A native app can set them. This is the biggest quality difference for fast turns.
- Requests with a maximum frame rate have been unreliable. [WebKit bug 261461](https://bugs.webkit.org/show_bug.cgi?id=261461) is marked fixed, but its reporters still saw it on a Mac with Safari 27.0.1 in October 2026. Ask for `ideal: 60` and measure.

### Safari or Chrome on the iPhone

Apple's rule 2.5.6 says browsing apps must use WebKit, with entitlements for other engines in the EU and Japan ([App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/)). Inference: Chrome on iPhone should behave like Safari in most places. Tell people to use Safari, because then there is one thing to test.

### HTTPS, foreground, lock and calls

- The camera needs an HTTPS page ([WebKit](https://webkit.org/blog/7763/a-closer-look-into-webrtc/)). GitHub Pages serves HTTPS.
- **The page must stay in front.** WebKit mutes the camera when the page is hidden, and this is on by default on iOS ([Document.cpp](https://github.com/WebKit/WebKit/blob/98a1ce90f932d1ce6b33da4ea03be6c98c04496c/Source/WebCore/dom/Document.cpp), [setting](https://github.com/WebKit/WebKit/blob/98a1ce90f932d1ce6b33da4ea03be6c98c04496c/Source/WTF/Scripts/Preferences/UnifiedWebPreferences.yaml)). Apple also bars camera use in the background ([AVFoundation](https://developer.apple.com/documentation/avfoundation/avcapturesession/interruptionreason/videodevicenotavailableinbackground)).
- **Screen Wake Lock works.** MDN's data gives iOS 18.4 ([WakeLock data](https://github.com/mdn/browser-compat-data/blob/main/api/WakeLock.json)). The 18.4 note is about home screen web apps ([Safari 18.4](https://webkit.org/blog/16574/webkit-features-in-safari-18-4/)). It needs a visible page.
- **Locking the phone stops the video.** This follows from the two rules above. Returning is not always clean: [WebKit bug 310349](https://bugs.webkit.org/show_bug.cgi?id=310349) (March 2026, user report) describes a black preview after lock or app switching.
- **Incoming call:** Apple lists a phone call as a reason for losing the _audio_ device ([reasons](https://developer.apple.com/documentation/avfoundation/avcapturesession/interruptionreason)). What happens to a video-only page during a call: not found. Inference: a full-screen call hides the page and stops the video. Do Not Disturb avoids it.
- **Heat:** Apple lists "system pressure, such as thermal duress" as a reason the camera stops (same page).

### Codecs

- **H.264 is the safe choice.** WebKit encodes it with VideoToolbox ([encoder](https://github.com/WebKit/WebKit/blob/98a1ce90f932d1ce6b33da4ea03be6c98c04496c/Source/ThirdParty/libwebrtc/Source/webrtc/webkit_sdk/objc/components/video_codec/RTCVideoEncoderH264.mm)). VDO.Ninja also advises it first ([iOS page](https://docs.vdo.ninja/platform-specific-issues/ios)).
- **There is a trap at 60 fps.** Chromium's decoder list uses 720p at 30 fps, H.264 level 3.1, as its default ([rtc_video_decoder_factory.cc](https://chromium.googlesource.com/chromium/src/+/HEAD/third_party/blink/renderer/platform/peerconnection/rtc_video_decoder_factory.cc)). We checked Edge 159 on this PC: every H.264 entry it offers is level 3.1. WebKit's encoder works out a "maximal allowed frame rate" from that level, which is 30 fps at 720p. In the code we read, this sets the encoder's _expected_ rate and logs a warning. It does not drop frames there. VDO.Ninja's report of 1080p60 agrees with that. Inference: 60 fps can pass, but the encoder may plan its bits for 30 fps.
- **HEVC** is on in WebKit. Chrome added it to WebRTC in version 136, only where the PC has hardware for it ([Chrome 136](https://developer.chrome.com/release-notes/136), [Chrome Status](https://chromestatus.com/feature/5153479456456704)). Edge 159 did not list it in our check, but that run was headless, so this is not proof.
- **VP8** runs in software on the iPhone and heats it (VDO.Ninja guide). Avoid it.
- **AV1** is on in WebKit's settings for Apple devices. Which iPhones encode it in hardware through Safari: not found.

### Holding resolution and frame rate

- MDN lists `maxBitrate`, `maxFramerate`, `scaleResolutionDownBy` and `degradationPreference` for Safari ([RTCRtpSender data](https://github.com/mdn/browser-compat-data/blob/main/api/RTCRtpSender.json)), and `contentHint` from Safari 12.1 ([MediaStreamTrack data](https://github.com/mdn/browser-compat-data/blob/main/api/MediaStreamTrack.json)).
- `maintain-framerate` once did nothing in Safari. The fix landed in September 2023, and the reporter confirmed it in February 2024 ([bug 261266](https://bugs.webkit.org/show_bug.cgi?id=261266)).
- **Safari cannot promise both.** The value `maintain-framerate-and-resolution` is in Chrome 144 but not in Safari (RTCRtpSender data). In the W3C draft, `motion` leads to keeping the frame rate and `detail` leads to keeping the resolution ([mst-content-hint](https://www.w3.org/TR/mst-content-hint/)).
- The PC side can smooth out jitter with `jitterBufferTarget`, in Chrome since 124 ([RTCRtpReceiver data](https://github.com/mdn/browser-compat-data/blob/main/api/RTCRtpReceiver.json)). Inference: this suits the app, because a constant delay is fine.

### Same Wi-Fi

- **No permission prompt.** Apple says traffic from Safari and WKWebView does not need local network access ([TN3179](https://developer.apple.com/documentation/technotes/tn3179-understanding-local-network-privacy)).
- Safari shares its local address once the page has camera access ([WebKit](https://webkit.org/blog/7763/a-closer-look-into-webrtc/)).
- Chromium replaces the PC's local address with an mDNS name, unless the site has camera permission ([Chromium notice](https://groups.google.com/a/chromium.org/g/blink-dev/c/z5hSy6Rf_aE/m/amoojRkSAgAJ)). Inference: a PC with no webcam may never have given that permission. The link should still work, because the phone's address is visible.
- **Guest and campus Wi-Fi can block it.** Client isolation stops devices on one network from reaching each other. Cisco Meraki describes it as useful for guest networks ([Meraki](https://documentation.meraki.com/Wireless/Operate_and_Maintain/How_Tos/Firewall_and_Traffic_Shaping/Wireless_Client_Isolation)). The iPhone's own hotspot may get around this: not tested.

### STUN, TURN and who pays

- On one home network, neither should be needed (inference). STUN helps when the devices are on different networks. TURN relays the video when no direct path exists.
- Cloudflare's STUN is "free and unlimited". Its TURN has a free tier of 1,000 GB, then costs $0.05 per GB ([FAQ](https://developers.cloudflare.com/realtime/turn/faq/)).
- Our sum: 8 Mbps is 3.6 GB an hour, so 1,000 GB is about 278 hours. After that, an hour costs about $0.18. The app's owner would pay.
- TURN needs a secret key on a server ([credentials](https://developers.cloudflare.com/realtime/turn/generate-credentials/)). GitHub Pages cannot hold one. A Supabase function could.
- With TURN, the video passes through a third party, though not through the app's own servers. The owner has to decide if that is acceptable.

### Connecting the two devices

- **Supabase Realtime fits.** The free plan allows 200 connections at once, 100 messages a second and 256 KB per broadcast ([limits](https://supabase.com/docs/guides/realtime/limits)), and 2 million messages a month ([pricing](https://supabase.com/pricing)). Inference: pairing needs a few dozen messages, and both sides can disconnect after it. The limit is then 200 people pairing or waiting at once.
- **A free project pauses after a week with too little activity** ([pausing](https://supabase.com/kb/faqs/platform/free-project-pausing)). Pairing would then fail until the owner restores it.
- **No server at all is not practical.** WebRTC needs an answer back from the phone. With QR codes both ways, the PC must read the phone's screen, and that needs a webcam on the PC. Many of these users want the phone because they have none (inference).

### It already exists

VDO.Ninja does this from Safari and is open source under AGPL-3.0 ([licence](https://github.com/steveseguin/vdo.ninja/blob/develop/LICENSE)). It is a cheap way to test the idea with a real iPhone before writing code.

### A variant: record on the phone, send afterwards

Inference, not tested by anyone we found. The phone page could show a rough live picture on the PC and also record a sharp copy with `MediaRecorder`. Safari has this from iOS 14, with a bitrate setting ([MediaRecorder data](https://github.com/mdn/browser-compat-data/blob/main/api/MediaRecorder.json)). After the solve, it sends the copy over the same link. Wi-Fi trouble would then delay the reading, not damage it. Whether an iPhone can do both at 60 fps is unknown.

## 2. iPhone apps with a Windows program

Versions and dates come from Apple's store data, read 2026-12-25.

| App                   | Last iPhone update | Windows                 | Free version                                 | Paid                                |
| --------------------- | ------------------ | ----------------------- | -------------------------------------------- | ----------------------------------- |
| Camo                  | 2.4.4, 2026-12-14  | 10 or later             | 720p, no watermark                           | Pro: price not found on the page    |
| DroidCam              | 10.1, 2026-11-17   | 10 and 11               | 640x480; HD only as a trial with a watermark | $4.99 or $12.99                     |
| iVCam                 | 7.3.2, 2025-11-12  | 7 SP1 to 11             | Trial with watermark and ads, then 640x480   | $7.99 or $12.99 a year, $24.99 once |
| Iriun                 | 2.9.4, 2026-11-14  | 7 or later              | Limits not stated by the maker               | $6.99                               |
| NDI Camera            | 3.3, 2026-03-16    | 10 or later (NDI Tools) | None                                         | $19.99                              |
| Camera for OBS Studio | 3.6.4, 2026-09-15  | Through OBS             | Limits not found                             | From $4.99 a month                  |
| LensLink Camera       | 1.17.1, 2026-10-04 | Through OBS 32 or later | Everything; open source                      | None                                |
| EpocCam               | Discontinued       | -                       | -                                            | -                                   |

**Camo** ([pricing](https://camo.com/pricing), [overview](https://camo.com/support/camo/camo-overview), [FAQ](https://camo.com/support/camo/camo-faq))

- The pricing table ticks these for the free version: 720p and below, "access to all frame rates", and exposure and shutter speed. Only resolutions above 720p need Pro.
- **Sources disagree on free 60 fps.** The 2022 launch post said 60 fps was for Pro users ([Camo 1.8](https://camo.com/blog/camo-60fps-smartzoom-release)). The current pricing page and overview say otherwise. We trust the current pages, but nobody here has tried it.
- The maker names Chrome and Edge. Brave is not named. Inference: it should work, because Camo appears as a normal camera.
- On Windows it installs Apple's standard phone components if they are missing.
- The maker advises USB over Wi-Fi when frames drop, and plugging the phone straight into the PC ([troubleshooting](https://camo.com/support/camo/troubleshooting-camo)).
- Third-party articles give $4.99 to $8.99 a month for Pro. **UNVERIFIED**, and they conflict.

**DroidCam** ([App Store](https://apps.apple.com/us/app/id1510258102), [help](https://droidcam.app/help/), [Windows](https://droidcam.app/windows/))

- 720p is its default and recommended size, and 60 fps is set in both the phone app and the Windows program.
- The free picture is 640x480. **The app would not refuse it**, because it checks the frame rate and only _asks_ for 720p.

**iVCam** ([maker](https://www.e2esoft.com/ivcam/), [purchase page](https://www.e2esoft.com/?p=99255), [App Store](https://apps.apple.com/us/app/id1164464478))

- It has exposure and ISO settings, but some camera settings are restricted after the trial.
- It decodes on the graphics card by default. Inference: this competes with the cube reader.

**Iriun** ([maker](https://iriun.com), [App Store](https://apps.apple.com/us/app/id1439303579))

- The maker describes it as wireless. Its free resolution, frame rate and watermark are not on its pages, and secondary sources conflict.

**OBS routes** ([LensLink](https://lenslink.cam), [LensLink on the App Store](https://apps.apple.com/us/app/id6790673163), [Camera for OBS Studio](https://apps.apple.com/us/app/id1352834008), [OBS Virtual Camera](https://obsproject.com/kb/virtual-camera-guide))

- LensLink is free and open source (GPL-2.0 or later). Its listing gives up to 4K at 60 fps, a shutter control, and Wi-Fi or USB.
- The user then starts OBS Virtual Camera and picks it in the browser.
- A different app has a nearly identical name, "LensLink: Live Camera for OBS". Link to the exact one.

**NDI Camera** ([App Store](https://apps.apple.com/us/app/id1477266080), [NDI Webcam Input](https://ndi.video/tools/ndi-webcam/)) was called NDI HX Camera. It has a 3.1 rating and costs $19.99, so there is no reason to suggest it.

**EpocCam** is gone. Elgato says it "is no longer available" ([Elgato](https://www.elgato.com/us/en/s/epoccam)).

## 3. Microsoft's route

**It does not support iPhone.** The connected camera page asks for an "Android device running Android 10 or later" and does not mention iPhone ([Microsoft: use your mobile device's camera](https://support.microsoft.com/en-us/windows/apps/phonelink/use-your-mobile-device-s-camera)). The settings page also lists only Android ([manage mobile devices](https://support.microsoft.com/en-us/windows/apps/phonelink/manage-mobile-devices-in-windows)).

Phone Link does pair with iPhone, for calls, messages, notifications and recent photos ([Microsoft](https://www.microsoft.com/en-us/windows/sync-across-your-devices)). We found no page offering the camera. This could confuse people: an iPhone can be "linked" and still not appear as a camera.

## 4. Apple's route

**Continuity Camera needs a Mac.** Apple asks for "any Mac compatible with macOS Ventura 13 or later" and does not mention Windows ([Apple](https://support.apple.com/en-us/102546), May 2026).

- **iCloud for Windows** covers photos, files and passwords, not a live camera ([Apple](https://support.apple.com/guide/icloud-windows/welcome/icloud)).
- **AirPlay** sends to an Apple TV, a compatible smart TV or display, or a Mac ([Apple](https://support.apple.com/en-us/102661)). Apple lists no Windows receiver.
- **Other AirPlay receivers** exist, such as the open-source UxPlay, which runs on Windows ([UxPlay](https://github.com/FDH2/UxPlay)). They mirror the screen. Inference: getting that into the browser also needs OBS and a camera app that hides its buttons. Not worth suggesting.

## 5. A cable and no app

**Not as a webcam.** Apple's USB-C page lists charging, data, audio, displays and accessories. It does not list acting as a camera ([Apple](https://support.apple.com/en-us/105099)). Windows has a built-in driver for standard USB (UVC) cameras ([Microsoft](https://learn.microsoft.com/en-us/windows-hardware/drivers/stream/usb-video-class-driver-overview)), but the iPhone would have to present itself as one. We found no Apple page saying it does. This is an absence of evidence, not a statement by Apple.

**HDMI and a capture card can work.**

- USB-C iPhones send up to 4K at 60 Hz to an HDMI display. Apple's list leaves out the iPhone 16e, 17e and Air (same Apple page).
- Lightning iPhones need the Lightning Digital AV Adapter, which gives up to 1080p ([Apple](https://www.apple.com/shop/product/mw2p3am/a/lightning-digital-av-adapter)).
- The phone mirrors its screen, buttons included. An app with a clean picture is needed, such as HDMI Cam at $1.99 ([App Store](https://apps.apple.com/us/app/id6757703325)).
- Inference: a card that acts as a standard USB camera appears in the browser. Some cheap cards may not reach 60 fps. We did not compare cards.

## 6. Record on the iPhone and move the file

The app already takes an uploaded video. This route has no live compression and no Wi-Fi jitter. It gives up the hands-free timer and the live scramble check.

**Settings that matter**

- **Format.** Settings > Camera > Formats > Most Compatible records H.264. The default is HEVC ([Apple](https://support.apple.com/en-us/116944)). HEVC may still play: Edge 159 on this PC answered "probably" for an HEVC MP4. That depends on the PC.
- **Auto FPS. This one can break uploads.** In low light the iPhone may drop to 24 fps ([Apple](https://support.apple.com/guide/iphone/change-video-recording-settings-iphc1827d32f/ios)). That is under the app's 28.5 limit. Turn it off for both 30 and 60 fps video.
- **HDR.** The same page shows how to turn off HDR Video. Inference: HDR can shift the sticker colours, so turn it off.
- **Variable frame rate.** We found no Apple page that says how evenly spaced the frames are. Auto FPS shows the rate can change within a setting. The app should keep using each frame's own time.

**Ways to move the file**

- **USB:** install Apple Devices, trust the PC, then import in the Windows Photos app ([Apple](https://support.apple.com/en-us/120267)). The video "might be converted" to H.264 on the way. Settings > Apps > Photos > Keep Originals stops that ([Apple](https://support.apple.com/en-us/116944)).
- **iCloud:** iCloud Photos keeps the original format, size and frame rate (same page). It downloads through iCloud for Windows ([Apple](https://support.apple.com/guide/icloud-windows/download-and-view-photos-and-videos-icw2ed20ffd1/icloud)). It is slow for big files and uses iCloud space.
- **Local Wi-Fi:** [LocalSend](https://localsend.org) has free apps for iOS and Windows. [PairDrop](https://github.com/schlagmichdoch/PairDrop) works in the browser and uses WebRTC. Both hit the same client isolation problem.

## What this means for the app

This section is our own judgement.

### Tell iPhone and Windows users now

The plan's camera picker table says "Step 7" for this pair. It can say this instead:

1. Install **Camo Camera** on the iPhone and **Camo Studio** on the PC. The free version is enough.
2. Connect them with a USB cable. Use Wi-Fi only if there is no cable.
3. In Camo Studio, choose 1280x720 and 60 fps. If the picture is bright enough, use a faster shutter speed.
4. Turn off effects, auto framing and the watermark.
5. In CubeMetrics, choose the Camo camera in the camera list.

Also say these things:

- Phone Link shows an iPhone but cannot use its camera.
- If Camo does not work, record with Most Compatible on and Auto FPS off, then use Upload video.
- DroidCam and iVCam are paid alternatives. DroidCam is free only at 640x480, and iVCam drops to that size after its trial.

Mark the Camo steps as "not tried by us" until somebody tests them.

**A small gap in the app:** it checks the frame rate but not the size, so a 640x480 camera passes. It also uses the median gap between frames, so a stream that drops some frames can still pass. Both matter more with phones than with webcams. A warning for small pictures and a count of missed frames would catch them.

### Build later

Keep step 7, but test before designing it:

1. **Test with VDO.Ninja first.** It needs an iPhone, a PC and no code. If the picture is too poor there, a home-made version is unlikely to be better.
2. **If the live link is good enough,** build it with H.264, a high `maxBitrate`, `maintain-framerate`, a jitter buffer on the PC, a wake lock, and Supabase for pairing only.
3. **If live frames drop but the camera is good,** build the variant that records on the phone and sends the sharp copy after the solve.
4. **Start without TURN.** Say "use the same Wi-Fi" and offer Camo over USB when the link fails. Add TURN only if many people fail to connect.

Do not build a native iPhone app or a Windows driver. Camo already does both.

The roadmap's test, sending old recordings through a video link, is still useful for compression. It does not test the iPhone's camera, encoder, heat or Wi-Fi. A real iPhone is needed for those.

### Measurements that need a real iPhone and PC

- Camo free at 720p60 over USB and Wi-Fi: real frame rate, missed frames and watermark, in Chrome, Edge and Brave.
- How many of the same solves are read correctly from Camo, the QR link and a normal webcam.
- Safari at 720p60 and 1080p60: frames captured, sent and received, on an older and a newer iPhone.
- The bitrate at which stickers stay readable during fast turns.
- Blur at 60 fps in evening room light, in Safari and with a set shutter speed in Camo.
- Heat and frame rate after 30 minutes, with the phone charging.
- Lock, app switch and incoming call: does the video return by itself?
- Home Wi-Fi, guest Wi-Fi and the iPhone's hotspot: does it connect without TURN?
- Whether decoding the phone's video slows the cube reader on the graphics card.

## Unverified list

- Free 60 fps in Camo, and the price of Camo Pro.
- Free limits of Iriun and of Camera for OBS Studio; the top resolution and frame rate of NDI Camera.
- 720p60 or 1080p60 from Safari on iOS 26 or 27. The best source is from May 2023.
- HEVC over WebRTC in Edge and Brave, and AV1 encoding on iPhone.
- What a phone call does to a video-only page.
- Any direct Apple statement that an iPhone cannot be a USB webcam.
- The iPhone hotspot as a way around blocked Wi-Fi.
