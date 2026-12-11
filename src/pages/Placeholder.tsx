// Stand-in for a page that a later build step fills in; lists what it will hold.
export function Placeholder({ title, step, items }: { title: string; step: number; items: string[] }) {
  return (
    <section>
      <h1>{title}</h1>
      <div className="card">
        <p className="muted">Coming in build step {step}:</p>
        <ul>
          {items.map((i) => (
            <li key={i}>{i}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}
