export default function NotFound() {
  return (
    <main>
      <h1>Paste unavailable or expired</h1>
      <p className="sub">
        This paste does not exist, has expired, or has reached its view limit.
      </p>
      <p className="meta">
        <a href="/">Create a new paste</a>
      </p>
    </main>
  );
}
