// Team phone numbers, email and office: shown beside the contact form (Contact and Sell pages).
export function ContactDetails({ label = "GET IN TOUCH", title = "Expert advice is one conversation away." }: { label?: string; title?: string }) {
  return <div className="contact-details"><p className="section-label">{label}</p><h2>{title}</h2>
    <div><b>Davinder Toor</b><a href="tel:4039264000">403-926-4000</a><span>Founder &amp; REALTOR® · eXp Realty</span></div>
    <div><b>Eknoor Toor</b><a href="tel:4039261122">403-926-1122</a><span>REALTOR® · LPT Realty</span></div>
    <div><b>Email</b><a href="mailto:info@tooravenues.com">info@tooravenues.com</a></div>
    <div><b>Head office</b><span>#700 - 1816 Crowchild Trail NW<br />Calgary, AB T2M 3Y7</span><span>Monday–Friday · 9:00 AM–6:00 PM</span></div>
  </div>;
}
