import { useState } from "react";

const PHONES = { iphone: "iPhone", android: "Android" } as const;
type Phone = keyof typeof PHONES;

function Android() {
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
      <p>Stand the phone on its side where a webcam would be, or slightly higher.</p>
    </>
  );
}

export function PhoneSteps() {
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState<Phone | null>(null);
  return (
    <div className="cm-phone">
      <button type="button" className="cm-linkbtn" aria-expanded={open} onClick={() => setOpen(!open)}>
        Use your phone
      </button>
      {open && (
        <div role="group" aria-label="Your phone" className="cm-choices">
          {(Object.keys(PHONES) as Phone[]).map((name) => (
            <button key={name} type="button" aria-pressed={name === phone} onClick={() => setPhone(name)}>
              {PHONES[name]}
            </button>
          ))}
        </div>
      )}
      {open && phone === "iphone" && <p>Not yet. Use a webcam for now.</p>}
      {open && phone === "android" && <Android />}
    </div>
  );
}
