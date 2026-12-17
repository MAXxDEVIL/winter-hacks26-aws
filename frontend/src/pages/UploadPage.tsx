import { Link } from 'react-router'
import { BrutalCard } from '../components/ui/BrutalCard'

export default function UploadPage() {
  return (
    <section className="intro">
      <p className="eyebrow">YOUR FOOTAGE, YOUR RECIPE</p>
      <h1>Video upload</h1>
      <BrutalCard>
        <h2>Upload tools are next</h2>
        <p>
          File selection and recording are not available in this build. No video
          will be sent.
        </p>
      </BrutalCard>
      <Link to="/" className="text-link">
        Back to home
      </Link>
    </section>
  )
}
