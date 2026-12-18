// チーム名の表示。全角スペース「　」の位置で改行し、言葉の途中では切れにくくする。
export default function TeamName({ name }: { name: string }) {
  const parts = name.split(/\u3000+/).filter(Boolean);
  return (
    <>
      {parts.map((p, i) => (
        <span key={i} className="tn-part">{p}</span>
      ))}
    </>
  );
}

/** 「（60分）」のようなカッコ部分を途中で改行させない */
export function NoBreakParen({ text }: { text: string }) {
  const parts = text.split(/([（(][^（()）]{1,12}[）)])/);
  return <>{parts.map((p, i) => (i % 2 ? <span key={i} className="nobr">{p}</span> : p))}</>;
}
