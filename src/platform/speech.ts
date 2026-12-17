const FEMALE = /zira|aria|jenny|hazel|susan|eva|female|samantha|victoria|karen|moira|tessa|libby|sonia|michelle/i;

let voices: SpeechSynthesisVoice[] = [];
if ("speechSynthesis" in window) {
  const refreshVoices = () => (voices = speechSynthesis.getVoices());
  refreshVoices();
  speechSynthesis.addEventListener("voiceschanged", refreshVoices);
}

export function speak(text: string, voice: "male" | "female", volume: number) {
  if (!("speechSynthesis" in window)) return;
  const english = (voices.length ? voices : speechSynthesis.getVoices()).filter((v) => v.lang.startsWith("en"));
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.voice = english.find((v) => FEMALE.test(v.name) === (voice === "female")) ?? english[0] ?? null;
  utterance.volume = volume / 100;
  speechSynthesis.cancel();
  speechSynthesis.speak(utterance);
}
