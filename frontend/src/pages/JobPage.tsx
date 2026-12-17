import { useParams } from 'react-router'
import { BrutalCard } from '../components/ui/BrutalCard'

export default function JobPage() {
  const { jobId } = useParams()
  return (
    <section className="intro">
      <p className="eyebrow">KITCHEN ORDER TICKET</p>
      <h1>Processing</h1>
      <BrutalCard>
        <h2>Job created</h2>
        <p>
          Job <strong>{jobId}</strong> was created. Status polling and the
          recipe view are not built yet.
        </p>
      </BrutalCard>
    </section>
  )
}
