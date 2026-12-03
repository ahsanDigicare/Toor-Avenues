import type { Metadata } from "next";
import Image from "next/image";
import { InnerCta, InnerPage, PageHero } from "../site-components";

export const metadata: Metadata = { title: "About ToorAvenues | REALTORS® Helping Buyers and Sellers Across Canada", description: "Meet the ToorAvenues team: Calgary-based REALTORS® with live listings and guidance for buyers and sellers across Canada." };

// Moved from the homepage: mission statement with the founder card (styles: .ed-about / .ed-founder in globals.css).
function AboutIntro() {
  return <section className="ed-section ed-about ed-shell">
    <div>
      <p className="ed-label">ABOUT US</p>
      <h2>Market knowledge. Real relationships. Your trusted partner across Canada.</h2>
      <p className="lead">ToorAvenues — where your goals become our mission.</p>
      <p>We believe real estate is more than just buying and selling — it’s about building relationships, creating opportunities, and turning dreams into addresses.</p>
      <h3>Turning dreams into addresses.</h3>
      <p>Personalized guidance. Thoughtful decisions. A place that feels like you.</p>
      <a href="#team">Meet the team</a>
    </div>
    <div className="ed-founder">
      <div><Image src="/figma-home/about-portrait.png" alt="Davinder Toor" fill sizes="382px" /></div>
      <section>
        <h3>Davinder Toor</h3>
        <p>Founder &amp; REALTOR® EXP REALTY</p>
        <a href="tel:+14039264000">403-926-4000</a>
        <Image src="/figma-home/about-exp.png" alt="eXp Realty" width={96} height={63} />
      </section>
      <small>TOOR — Team of Outstanding REALTORS®</small>
    </div>
  </section>;
}

export default function AboutPage() {
  return <InnerPage><PageHero eyebrow="ABOUT TOORAVENUES" title="Your goals become our mission." copy="Experience, integrity, and a genuine commitment to helping clients across Canada move forward with confidence." image="cranston.png" />
    <AboutIntro />
    <section className="inner-section shell" id="team"><div className="content-split"><div><p className="section-label">OUR STORY</p><h2>Real estate built on relationships and results.</h2></div><div><p>ToorAvenues brings together market knowledge, analytical thinking, personalized attention, and a practical approach to every purchase and sale. Based in Calgary, we help clients search, compare and plan moves across Canada.</p><p>We believe the best real estate experience is informed, responsive, and centered on what success means to each client.</p></div></div><div className="team-grid"><article><div><Image src="/assets/founder.png" alt="Davinder Toor" fill sizes="(max-width: 760px) 100vw, 50vw" /></div><small>FOUNDER &amp; REALTOR® · EXP REALTY</small><h2>Davinder Toor</h2><p>Working in Calgary real estate since 2012, Davinder combines market knowledge, strategic thinking, and a results-driven approach with attentive client service.</p><a href="tel:4039264000">403-926-4000</a></article><article className="team-copy-card"><small>REALTOR® · LPT REALTY</small><h2>Eknoor Toor</h2><p>Eknoor brings local knowledge, business insight, and a genuine passion for helping clients navigate Calgary real estate with clarity and care.</p><a href="tel:4039261122">403-926-1122</a><a href="mailto:eknoorktoor@gmail.com">eknoorktoor@gmail.com</a></article></div></section><InnerCta title="Meet your local real estate partners." /></InnerPage>;
}
