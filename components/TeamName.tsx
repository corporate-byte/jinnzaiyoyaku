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
