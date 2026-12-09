import { Link } from 'react-router';
import { Empty } from '../components/ui/kit';

export function NotFound() {
  return <div className="panel"><Empty title="Page not found" action={<Link className="btn" to="/">Go to the overview</Link>}>This view does not exist.</Empty></div>;
}
