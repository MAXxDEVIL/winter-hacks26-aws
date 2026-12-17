import { BrutalCard } from '../components/ui/BrutalCard'

export default function HomePage() {
  return (
    <section className="intro">
      <p className="eyebrow">THE VIDEO RECIPE BOOK</p>
      <h1>
        From footage
        <br />
        to flavour.
      </h1>
      <p className="intro-copy">
        Turn cooking videos into ingredients, instructions, and moments you can
        jump back to.
      </p>
      <BrutalCard>
        <h2>Kitchen under construction</h2>
        <p>Application setup is complete. Video tools are being built.</p>
      </BrutalCard>
    </section>
  )
}
