// NotFoundScreen — any address that matches no screen, or a stock/list that does not exist (spec 2.6).
import { Link } from 'react-router-dom';

interface Props {
  title?: string;
  message?: string;
}

export default function NotFoundScreen({ title = 'Page not found', message = 'There is no page at this address.' }: Props) {
  return (
    <section className="not-found card">
      <h1>{title}</h1>
      <p>{message}</p>
      <p><Link className="btn btn-primary" to="/markets">Go to Markets</Link></p>
    </section>
  );
}
