import { Link } from "react-router";
import { useTitle } from "../components/Layout";
import { Message } from "../components/States";

export function NotFound() {
  useTitle("Page not found");
  return (
    <Message wholePage title="Page not found">
      <p>There is nothing at this address.</p>
      <Link to="/" className="btn">
        Go to the home page
      </Link>
    </Message>
  );
}
