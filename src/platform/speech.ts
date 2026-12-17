/** Female voice names Windows and Chrome ship; anything else counts as male. */
const FEMALE = /zira|aria|jenny|hazel|susan|eva|female|samantha|victoria|karen|moira|tessa|libby|sonia|michelle/i;

// Browsers load their voice list late; ask early and keep it current, so the
// first alert can already use the chosen voice.
let voices: SpeechSynthesisVoice[] = [];
if ("speechSynthesis" in window) {
  const load = () => (voices = speechSynthesis.getVoices());
  load();
  speechSynthesis.addEventListener("voiceschanged", load);
}

/** The inspection alerts, spoken by the browser's speech engine in an English voice. */
export function speak(text: string, voice: "male" | "female", volume: number) {
  if (!("speechSynthesis" in window)) return;
  const english = (voices.length ? voices : speechSynthesis.getVoices()).filter((v) => v.lang.startsWith("en"));
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.voice = english.find((v) => FEMALE.test(v.name) === (voice === "female")) ?? english[0] ?? null;
  utterance.volume = volume / 100;
  speechSynthesis.cancel();
  speechSynthesis.speak(utterance);
}
