import { useEffect, useState } from "react";
import { QrCode } from "./QrCode";

const PHONES = { iphone: "iPhone", android: "Android" } as const;
type Phone = keyof typeof PHONES;

export interface PhonePairing {
  link: string;
  connected: boolean;
  onLooking: (looking: boolean) => void;
}

function Scan({ link, connected, onLooking }: PhonePairing) {
  useEffect(() => {
    onLooking(true);
    return () => onLooking(false);
  }, [onLooking]);
  if (connected)
    return (
      <p>
        The phone is connected. Stand it upright where a webcam would be, or slightly higher, and keep its page open.
      </p>
    );
  return (
    <div className="cm-phone-scan">
      <QrCode text={link} label="Code to scan with your phone" />
      <ol>
        <li>Put the phone on the same Wi-Fi as this computer.</li>
        <li>Scan this code with the phone&apos;s camera and open the link.</li>
        <li>Tap Start camera, and allow the camera.</li>
        <li>Stand the phone upright where a webcam would be, or slightly higher.</li>
      </ol>
      <p>This window notices the phone by itself. The picture goes straight from the phone to this computer.</p>
    </div>
  );
}

function OtherAndroidWays() {
  return (
    <>
      <h3>Without a cable: Windows 11, and Android 10 or later</h3>
      <ol>
        <li>Put the phone and the computer on Wi-Fi.</li>
        <li>On the computer, open Settings → Bluetooth &amp; devices → Mobile devices.</li>
        <li>Choose Add device, scan the code with the phone, and follow the steps on the phone.</li>
        <li>Back on the computer, choose Manage devices and turn on &ldquo;Use as connected camera&rdquo;.</li>
        <li>Pick the phone in the list above.</li>
      </ol>
      <h3>With a USB cable: Pixels, and some other phones with Android 14 or later</h3>
      <ol>
        <li>Connect the phone with a cable that carries data. On a Mac, use a USB 2 cable.</li>
        <li>
          On the phone, tap the USB notification, and choose Webcam. If Webcam is not there, the phone can&apos;t.
        </li>
        <li>Pick the phone in the list above.</li>
      </ol>
      <p>Stand the phone where a webcam would be, or slightly higher.</p>
    </>
  );
}

export function PhoneSteps({ pairing }: { pairing: PhonePairing | null }) {
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState<Phone | null>(null);
  return (
    <div className="cm-phone">
      <button type="button" className="cm-linkbtn" aria-expanded={open} onClick={() => setOpen(!open)}>
        Use your phone
      </button>
      {open && pairing && <Scan {...pairing} />}
      {open && !pairing && (
        <div role="group" aria-label="Your phone" className="cm-choices">
          {(Object.keys(PHONES) as Phone[]).map((name) => (
            <button key={name} type="button" aria-pressed={name === phone} onClick={() => setPhone(name)}>
              {PHONES[name]}
            </button>
          ))}
        </div>
      )}
      {open && !pairing && phone === "iphone" && <p>Not yet. Use a webcam for now.</p>}
      {open && !pairing && phone === "android" && <OtherAndroidWays />}
      {open && pairing && !pairing.connected && (
        <details className="cm-phone-other">
          <summary>If the code doesn&apos;t work: other ways for Android</summary>
          <OtherAndroidWays />
        </details>
      )}
    </div>
  );
}
