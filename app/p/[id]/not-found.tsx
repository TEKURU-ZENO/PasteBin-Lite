export default function NotFound() {
  return (
    <main className="page">
      <a href="/" className="mark">
        <b>Ephemera</b>
        <span>a vanishing pastebin</span>
      </a>

      <section className="vanished">
        <h1>This note has vanished.</h1>
        <p>
          It never existed, its time ran out, or it reached its last read. Either way, there&rsquo;s
          nothing left to show.
        </p>
        <a className="btn-primary" href="/">
          Write a new one
        </a>
      </section>
    </main>
  );
}
