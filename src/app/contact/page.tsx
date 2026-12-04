import type { Metadata } from "next";
import { Suspense } from "react";
import { InnerPage, PageHero } from "../site-components";
import { ContactDetails } from "./contact-details";
import { ContactForm } from "./contact-form";

export const metadata: Metadata = { title: "Contact ToorAvenues | Real Estate Across Canada", description: "Contact ToorAvenues for buying, selling, property-search and home-value guidance anywhere in Canada." };

async function PrefilledContactForm({ searchParams }: { searchParams: PageProps<"/contact">["searchParams"] }) {
  const params = await searchParams;
  const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";
  return <ContactForm interest={first(params.interest)} listing={first(params.listing)} />;
}

export default function ContactPage({ searchParams }: PageProps<"/contact">) {
  return <InnerPage><PageHero eyebrow="CONTACT TOORAVENUES" title="Let’s talk about what comes next." copy="Buying, selling, or still exploring? Tell us where you are in the process and we will help you choose the next step." image="hero.png" />
    <section className="contact-layout shell"><ContactDetails />
      <Suspense fallback={<ContactForm />}><PrefilledContactForm searchParams={searchParams} /></Suspense></section></InnerPage>;
}
