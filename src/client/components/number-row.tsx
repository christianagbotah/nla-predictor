export interface NumberRowProps {
  label: string;
  numbers: number[] | null;
  variant: "winning" | "machine";
}

export function NumberRow({ label, numbers, variant }: NumberRowProps) {
  return (
    <section className={`number-group number-group--${variant}`} aria-labelledby={`${variant}-numbers-label`}>
      <div className="number-group__heading">
        <h3 id={`${variant}-numbers-label`}>{label}</h3>
        <span>{variant === "winning" ? "Drawn" : "Machine"}</span>
      </div>
      {numbers === null ? (
        <p className="number-group__missing">Not supplied by this source</p>
      ) : (
        <ol className="number-row" aria-label={label}>
          {numbers.map((number, index) => (
            <li className="number-ball" key={`${variant}-${index}-${number}`}>
              {number}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
