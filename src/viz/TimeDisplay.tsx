/** Digits in the seven-segment face; words ("solve", "DNF") and a +2's "+" in the 14-segment one. */
export function TimeDisplay({ text, cue }: { text: string; cue: string }) {
  const time = /^([\d:.]+)(\+?)$/.exec(text);
  return (
    <div className={`time cue-${cue}${time ? "" : " word"}`} data-testid="time">
      {time ? (
        <>
          {time[1]}
          {time[2] && <span className="word">{time[2]}</span>}
        </>
      ) : (
        text
      )}
    </div>
  );
}
