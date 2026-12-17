import { Link } from 'react-router'

export default function NotFoundPage() {
  return (
    <section className="intro">
      <p className="eyebrow">404 / PAGE NOT FOUND</p>
      <h1>
        This page isn't
        <br />
        in the book.
      </h1>
      <p className="intro-copy">
        Check the address or return to the home page.
      </p>
      <Link to="/" className="brutal-button brutal-button--primary">
        Back to home
      </Link>
    </section>
  )
}
