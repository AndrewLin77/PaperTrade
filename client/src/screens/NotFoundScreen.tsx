// NotFoundScreen — any address that matches no screen (spec 2.6).
import { Link } from 'react-router-dom';

export default function NotFoundScreen({ message = 'There is no page at this address.' }: { message?: string }) {
  return (
    <section className="not-found card">
      <h1>Page not found</h1>
      <p>{message}</p>
      <p><Link className="btn btn-primary" to="/markets">Go to Markets</Link></p>
    </section>
  );
}
