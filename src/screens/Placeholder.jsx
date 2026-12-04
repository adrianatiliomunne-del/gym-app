// Temporary screen used by the tab shell until each real screen is built.
export default function Placeholder({ eyebrow, title, meta, note }) {
  return (
    <section className="screen">
      <header className="screen-header">
        <div>
          {eyebrow && <div className="screen-eyebrow">{eyebrow}</div>}
          <h1 className="screen-title">{title}</h1>
        </div>
        {meta && <div className="screen-meta">{meta}</div>}
      </header>
      <p className="placeholder">{note}</p>
    </section>
  );
}
